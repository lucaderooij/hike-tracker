// Ronde 4 Taak 3: GPS-ruis per omgeving en telefoonklasse (fout = 2D-normaal met samenhang in de tijd + langzame bias).
// Bronnen en onderbouwing van de getallen: docs/onderzoek/2026-12-06-simulatiebank-basis.md en docs/DECISIONS.md.
import { projector } from '../vergelijk-adaptief.js';

const SIG = 1.5096; // Rayleigh: 68 % van de 2D-fouten ≤ 1,5096 σ (σ per as)
/**
 * Per omgevingssoort: r68 = gekozen 68 %-fout van het ruisdeel (m), bias = bandbreedte van de langzame bias (m, per run gekozen),
 * band = de bandbreedte uit het plan voor de totale fout (68 %), die de test bewaakt.
 */
export const SOORTEN = {
  open: { r68: 3.0, bias: [0, 0], band: [2, 4], titel: 'open (heide, weiland)' },
  dorp: { r68: 4.5, bias: [0, 0], band: [3, 6], titel: 'dorp' },
  bos: { r68: 6.0, bias: [5, 9], band: [7, 12], titel: 'bos met blad' },
  holleweg: { r68: 9.0, bias: [4, 8], band: [8, 15], titel: 'holle weg / hellingbos' },
  hoogbouw: { r68: 12.0, bias: [10, 18], band: [10, 30], dwars: true, titel: 'hoogbouw' },
};
/** fout = factor op ruis en bias; meld = factor op de gemelde nauwkeurigheid. */
export const KLASSEN = {
  T1: { fout: 0.7, meld: 1, titel: 'twee frequenties' },
  T2: { fout: 1, meld: 1, titel: 'gewoon' },
  T3: { fout: 1.6, meld: 1, titel: 'budget' },
  T4: { fout: 1, meld: 0.5, titel: 'meldt te optimistisch' },
  T5: { fout: 1, meld: 2, titel: 'meldt te somber' },
};
const TAU_S = 30;      // samenhang van het ruisdeel
const TAU_BIAS_S = 300; // de bias verandert langzaam

/**
 * ruisVoor({ omgevingSoort, telefoonKlasse, rng, straatRichting? })
 * - omgevingSoort: naam uit SOORTEN of functie (lat, lon) → naam;
 * - straatRichting(lat, lon) → hoek in radialen (oost = 0), voor de bias dwars op de straat bij hoogbouw.
 * → { fout(lat, lon, t) → { dLat, dLon, m, soort }, gemeld(fout) → accuracy | null }
 * fout() moet in oplopende t (s) worden aangeroepen; één rng-volgorde per run, dus deterministisch.
 */
export function ruisVoor({ omgevingSoort, telefoonKlasse = 'T2', rng: r, straatRichting = null }) {
  const kl = KLASSEN[telefoonKlasse]; if (!kl) throw new Error(`onbekende telefoonklasse ${telefoonKlasse}`);
  const soortOp = typeof omgevingSoort === 'function' ? omgevingSoort : () => omgevingSoort;
  let zx = 0, zy = 0, tLaatst = null;
  const bias = {}; // per soort: { m, doel, th, teken }
  for (const [naam, s] of Object.entries(SOORTEN)) {
    const doel = s.bias[0] + (s.bias[1] - s.bias[0]) * r.u();
    bias[naam] = { m: doel, doel, lo: s.bias[0], hi: s.bias[1], th: 2 * Math.PI * r.u(), teken: r.u() < 0.5 ? -1 : 1 };
  }
  const fout = (lat, lon, t) => {
    const soort = soortOp(lat, lon); const s = SOORTEN[soort]; if (!s) throw new Error(`onbekende omgevingssoort ${soort}`);
    const dt = tLaatst == null ? Infinity : Math.max(0, t - tLaatst); tLaatst = t;
    const rho = Math.exp(-dt / TAU_S), w = Math.sqrt(1 - rho * rho);
    zx = rho * zx + w * r.gauss(); zy = rho * zy + w * r.gauss();
    // bias: grootte trekt langzaam naar een nieuw doel binnen de band, richting draait langzaam
    for (const b of Object.values(bias)) {
      if (!Number.isFinite(dt)) continue;
      const rb = Math.exp(-dt / TAU_BIAS_S);
      if (r.u() < 1 - rb) b.doel = b.lo + (b.hi - b.lo) * r.u();
      b.m = rb * b.m + (1 - rb) * b.doel;
      b.th += 0.02 * Math.sqrt(dt) * r.gauss();
    }
    const sigma = (s.r68 / SIG) * kl.fout;
    let x = sigma * zx, y = sigma * zy;
    const b = bias[soort];
    if (b.m > 0) {
      const th = s.dwars && straatRichting ? straatRichting(lat, lon) + (b.teken * Math.PI) / 2 : b.th;
      x += b.m * kl.fout * Math.cos(th); y += b.m * kl.fout * Math.sin(th);
    }
    const k = 111195 * Math.cos((lat * Math.PI) / 180);
    return { dLat: y / 111195, dLon: x / k, m: Math.hypot(x, y), soort };
  };
  /** Gemelde nauwkeurigheid: 70 % verwachte fout van soort en klasse (met ± 15 % spreiding) + 30 % van de echte fout, × meldfactor. */
  const gemeld = (f) => {
    if (!f) return null;
    const s = SOORTEN[f.soort];
    const verwacht = Math.hypot(s.r68, (s.bias[0] + s.bias[1]) / 2) * kl.fout * (0.85 + 0.3 * r.u());
    return Math.round((0.7 * verwacht + 0.3 * f.m) * kl.meld * 10) / 10;
  };
  return { fout, gemeld };
}

/** Wat bij welk vlak hoort. Zuid-Limburg: bos = hellingbos (holle weg). */
const VLAK_SOORT = { bos: 'bos', heide: 'open', weiland: 'open', water: 'open', bebouwing: 'dorp' };
const CEL_M = 10, HOOGBOUW_M = 60, VUL_CELLEN = 2;

/**
 * Raster (10 m) met per cel de omgevingssoort en of het bos is (voor de verzendgaten).
 * Vlakken in fixturevolgorde (groot → klein: een kleiner vlak ligt er bovenop). Cellen zonder vlak krijgen de soort van een
 * vlak binnen 20 m (wegen liggen vaak net tussen twee vlakken), anders de basissoort van het gebied. Binnen 60 m van hoogbouw → hoogbouw.
 * Holle wegen (Zuid-Limburg): wegen met historic=hollow_way of hollow_way=yes, 10 m breed → holleweg.
 * → { soortOp(lat, lon), bosOp(lat, lon), aandeel(punten) }
 */
export function omgevingsKaart(o) {
  const P = projector(o.midden);
  const sw = P.xy({ lat: o.bbox.south, lon: o.bbox.west }), ne = P.xy({ lat: o.bbox.north, lon: o.bbox.east });
  const nx = Math.ceil((ne.x - sw.x) / CEL_M), ny = Math.ceil((ne.y - sw.y) / CEL_M);
  const NAMEN = Object.keys(SOORTEN); const code = (n) => NAMEN.indexOf(n) + 1;
  const cel = new Uint8Array(nx * ny), bos = new Uint8Array(nx * ny), hoog = new Uint8Array(nx * ny);
  const vul = (ring, cb) => {
    const xy = ring.map(([lat, lon]) => P.xy({ lat, lon }));
    const ys = xy.map((p) => p.y);
    const j0 = Math.max(0, Math.floor((Math.min(...ys) - sw.y) / CEL_M)), j1 = Math.min(ny - 1, Math.floor((Math.max(...ys) - sw.y) / CEL_M));
    for (let j = j0; j <= j1; j++) {
      const y = sw.y + (j + 0.5) * CEL_M; const xs = [];
      for (let i = 0, k = xy.length - 1; i < xy.length; k = i++) {
        const a = xy[i], b = xy[k];
        if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - sw.x) / CEL_M - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - sw.x) / CEL_M - 0.5));
        for (let i = i0; i <= i1; i++) cb(j * nx + i);
      }
    }
  };
  for (const v of o.vlakken) {
    if (v.soort === 'hoogbouw') { vul(v.ring, (c) => { hoog[c] = 1; }); continue; }
    const s = v.soort === 'bos' && o.holleWegen ? 'holleweg' : VLAK_SOORT[v.soort];
    vul(v.ring, (c) => { cel[c] = code(s); bos[c] = v.soort === 'bos' ? 1 : 0; });
  }
  // lege cellen: soort van een vlak binnen 20 m
  const kopie = cel.slice(), bkopie = bos.slice();
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i; if (kopie[c]) continue;
    let best = null;
    for (let d = 1; d <= VUL_CELLEN && !best; d++) for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const cc = jj * nx + ii; if (kopie[cc] && !best) best = cc;
    }
    cel[c] = best != null ? kopie[best] : code(o.soort); bos[c] = best != null ? bkopie[best] : 0;
  }
  // holle wegen
  if (o.holleWegen) for (const el of o.wegen.elements) {
    if (el.type !== 'way' || !(el.tags?.historic === 'hollow_way' || el.tags?.hollow_way === 'yes')) continue;
    for (const g of el.geometry) { const q = P.xy(g); const i = Math.floor((q.x - sw.x) / CEL_M), j = Math.floor((q.y - sw.y) / CEL_M);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < ny) cel[jj * nx + ii] = code('holleweg'); } }
  }
  // hoogbouw met 60 m eromheen
  const r = Math.round(HOOGBOUW_M / CEL_M);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!hoog[j * nx + i]) continue;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny || di * di + dj * dj > r * r) continue;
      cel[jj * nx + ii] = code('hoogbouw');
    }
  }
  const index = (lat, lon) => { const q = P.xy({ lat, lon }); const i = Math.floor((q.x - sw.x) / CEL_M), j = Math.floor((q.y - sw.y) / CEL_M);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const soortOp = (lat, lon) => { const c = index(lat, lon); return c < 0 ? o.soort : NAMEN[cel[c] - 1]; };
  const bosOp = (lat, lon) => { const c = index(lat, lon); return c >= 0 && bos[c] === 1; };
  const aandeel = (pts) => { const t = {}; for (const p of pts) { const s = soortOp(p.lat, p.lon); t[s] = (t[s] ?? 0) + 1 / pts.length; } return t; };
  return { soortOp, bosOp, aandeel };
}
