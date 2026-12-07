// Ronde 5 Taak 5 (I6, I7, P8): risicoklasse per checkpoint uit landgebruik (bos, bebouwing, hoogbouw).
// Overgenomen uit het prototype scripts/onderzoek/risicoscore.js (ronde 4 taak 6, archief): zelfde DREMPELS, zelfde
// rekenvolgorde. test/risico.test.js bewaakt dat de uitkomsten op de 7 bankgebieden gelijk blijven.
// Vlakken: [{ soort, ring: [[lat, lon], …] }], soort ∈ bos | heide | weiland | water | bebouwing | hoogbouw; een later vlak ligt bovenop.

/** Vooraf gekozen (DECISIONS ronde 4 taak 6), niet achteraf aangepast. */
export const DREMPELS = {
  straalBosM: 25, straalGebouwM: 50,
  bosHoog: 0.5, bosMidden: 0.2,   // aandeel bos binnen 25 m
  hoogbouwM: 50,                   // hoogbouw (≥ 6 lagen of ≥ 20 m) binnen 50 m → hoog
  bebouwingMidden: 0.5,            // aandeel bebouwing binnen 50 m → midden
  gemetenHoogBand: 3, gemetenMiddenBand: 2,
};
export const STAP_M = 2.5; // rasterstap voor de aandelen
/** Ronde 5 (P8): extra afstreepstraal bij klasse "hoog" als de instelling risicoStraal aan staat. */
export const RISICO_EXTRA_M = 10;
/** Reden uit de eigen nauwkeurigheidskaart (band "gemeten" ≥ 3); verandert de klasse nooit. */
export const REDEN_METINGEN = 'eigen kaart: slecht';
const LANDSCHAP = new Set(['bos', 'heide', 'weiland', 'water', 'bebouwing']);

const proj = (o) => { const kx = 111195 * Math.cos((o.lat * Math.PI) / 180); return (lat, lon) => ({ x: (lon - o.lon) * kx, y: (lat - o.lat) * 111195 }); };

/** Punt in ring (even-oneven), ring als [{x,y}]. */
export function inRing(p, ring) {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) binnen = !binnen;
  }
  return binnen;
}
/** Afstand (m) van p tot een vlak: 0 als p erin ligt. */
export function afstandTotRing(p, ring) {
  if (inRing(p, ring)) return 0;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * ex, p.y - a.y - t * ey));
  }
  return best;
}

/** Kenmerken rond een punt → { bos25, bebouwing50, hoogbouwM } (zie prototype). */
export function kenmerken(punt, vlakken, d = DREMPELS) {
  const P = proj(punt); const R = Math.max(d.straalBosM, d.straalGebouwM);
  const dichtbij = [];
  for (const v of vlakken) {
    const ring = v.ring.map(([la, lo]) => P(la, lo));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of ring) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    if (x0 > R || x1 < -R || y0 > R || y1 < -R) continue;
    dichtbij.push({ soort: v.soort, ring, x0, x1, y0, y1 });
  }
  const bovenste = (x, y) => {
    for (let i = dichtbij.length - 1; i >= 0; i--) {
      const v = dichtbij[i];
      if (!LANDSCHAP.has(v.soort) || x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1) continue;
      if (inRing({ x, y }, v.ring)) return v.soort;
    }
    return null;
  };
  let nB = 0, bos = 0, nG = 0, beb = 0;
  for (let y = -R; y <= R; y += STAP_M) for (let x = -R; x <= R; x += STAP_M) {
    const r = Math.hypot(x, y); if (r > R) continue;
    const s = bovenste(x, y);
    if (r <= d.straalBosM) { nB++; if (s === 'bos') bos++; }
    if (r <= d.straalGebouwM) { nG++; if (s === 'bebouwing') beb++; }
  }
  let hoogbouwM = Infinity;
  for (const v of dichtbij) if (v.soort === 'hoogbouw') hoogbouwM = Math.min(hoogbouwM, afstandTotRing({ x: 0, y: 0 }, v.ring));
  return { bos25: nB ? bos / nB : 0, bebouwing50: nG ? beb / nG : 0, hoogbouwM };
}

/** Risicoklasse uit de kenmerken → { klasse: 'laag' | 'midden' | 'hoog', redenen }. Gelijk aan het prototype. */
export function score({ bos25 = 0, bebouwing50 = 0, hoogbouwM = Infinity, gemetenBand = null } = {}, d = DREMPELS) {
  const hoog = [], midden = [];
  if (bos25 >= d.bosHoog) hoog.push('onder bomen'); else if (bos25 >= d.bosMidden) midden.push('bosrand');
  if (hoogbouwM <= d.hoogbouwM) hoog.push('hoogbouw');
  if (bebouwing50 >= d.bebouwingMidden) midden.push('bebouwing');
  if (gemetenBand != null && gemetenBand >= d.gemetenHoogBand) hoog.push(REDEN_METINGEN);
  else if (gemetenBand != null && gemetenBand >= d.gemetenMiddenBand) midden.push('eigen kaart: matig');
  return hoog.length ? { klasse: 'hoog', redenen: hoog } : midden.length ? { klasse: 'midden', redenen: midden } : { klasse: 'laag', redenen: [] };
}

const TEKSTEN = { 'onder bomen': 'onder bomen', bosrand: 'aan de bosrand', hoogbouw: 'tussen hoge gebouwen', bebouwing: 'tussen gebouwen',
  [REDEN_METINGEN]: 'eigen metingen: slecht' };
/** Reden in gewone taal (beheer). */
export const redenTekst = (reden) => TEKSTEN[reden] ?? String(reden);

/**
 * Klasse met de app-regel: alleen landgebruik bepaalt de klasse; een slechte eigen meting (band "gemeten" ≥ 3) voegt alleen
 * een reden toe (Task 5: nooit de klasse veranderen).
 */
export function risicoVan(punt, vlakken, gemetenBand = null) {
  const r = score(kenmerken(punt, vlakken));
  if (gemetenBand != null && gemetenBand >= DREMPELS.gemetenHoogBand) r.redenen = [...r.redenen, REDEN_METINGEN];
  return r;
}

/** Index van de band waarin de helft van de metingen valt (aantallen per band); null zonder metingen. */
export function mediaanBandVan(aantallen) {
  if (!Array.isArray(aantallen)) return null;
  const som = aantallen.reduce((t, x) => t + (Number(x) || 0), 0);
  if (!som) return null;
  let tot = 0;
  for (let i = 0; i < aantallen.length; i++) { tot += Number(aantallen[i]) || 0; if (tot >= som / 2) return i; }
  return aantallen.length - 1;
}
