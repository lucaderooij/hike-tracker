// Ronde 4 Taak 4 (H5, M3–M6): nauwkeurigheidskaart, pure functies.
// Vast raster van ± 50 × 50 m rond 52,2° NB; per vak alleen opgetelde aantallen per nauwkeurigheidsband.
// Geen tijden, team- of hike-id's per vak (privacy).
import { makeProjector } from '../geo/geo.js';
import { dropJumps } from './distance.js';

export const CEL_M = 50;
export const MIN_BIJDRAGEN = 3;
export const MIN_METINGEN = 30;
/** Bovengrens (incl.) per band in meters; null = meer dan 50 m. Ook gebruikt door het GPS-overzicht (ACC_BANDEN). */
export const BANDEN = [5, 10, 20, 50, null];
export const UITDUN_MS = 10_000;

const M_PER_GRAAD = 111_320;
const D_LAT = CEL_M / M_PER_GRAAD;
const D_LON = CEL_M / (M_PER_GRAAD * Math.cos((52.2 * Math.PI) / 180));

const sleutelVan = (r, c) => `${r}:${c}`;
/** Midden van het vak met sleutel 'r:c'. */
export function middenVan(sleutel) {
  const [r, c] = sleutel.split(':').map(Number);
  return { lat: (r + 0.5) * D_LAT, lon: (c + 0.5) * D_LON };
}

/** Vak van een punt: sleutel 'r:c' en het midden van het vak. */
export function celVan(lat, lon) {
  const sleutel = sleutelVan(Math.floor(lat / D_LAT), Math.floor(lon / D_LON));
  return { sleutel, ...middenVan(sleutel) };
}

/** Index van de band voor een waarde in meters (Infinity → laatste band). */
export function bandVan(m) {
  const i = BANDEN.findIndex((tot) => tot == null || m <= tot);
  return i < 0 ? BANDEN.length - 1 : i;
}

const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);

/** Afstandsfunctie (m) tot een polylijn, met een rasterindex van de segmenten; verder dan 100 m → Infinity. */
export function afstandTotPad(pad) {
  const punten = (pad ?? []).map(pt);
  if (punten.length < 2) return null;
  const pr = makeProjector(punten[0]);
  const xy = punten.map(pr.toXY);
  const G = CEL_M, idx = new Map();
  for (let i = 1; i < xy.length; i++) {
    const a = xy[i - 1], b = xy[i];
    for (let gx = Math.floor(Math.min(a.x, b.x) / G); gx <= Math.floor(Math.max(a.x, b.x) / G); gx++) {
      for (let gy = Math.floor(Math.min(a.y, b.y) / G); gy <= Math.floor(Math.max(a.y, b.y) / G); gy++) {
        const k = `${gx},${gy}`;
        if (!idx.has(k)) idx.set(k, []);
        idx.get(k).push(i);
      }
    }
  }
  return (p) => {
    const q = pr.toXY(p), gx = Math.floor(q.x / G), gy = Math.floor(q.y / G);
    let best = Infinity;
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      for (const i of idx.get(`${gx + dx},${gy + dy}`) ?? []) {
        const a = xy[i - 1], b = xy[i], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
        const t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * ex + (q.y - a.y) * ey) / l2)) : 0;
        best = Math.min(best, Math.hypot(q.x - (a.x + t * ex), q.y - (a.y + t * ey)));
      }
    }
    return best <= 2 * G ? best : Infinity;
  };
}

/**
 * Bijdrage van één patrouille: per vak { n, gemeld[5], gemeten[5] }.
 * - alleen fixes binnen het klokvenster `{ van, tot }` (optioneel; de service geeft het altijd mee);
 * - sprongen eruit (dropJumps, zonder nauwkeurigheidsgrens: slechte metingen horen juist op de kaart);
 * - per vak uitgedund tot ≥ 10 s tussen metingen, zodat stilstaan niet overheerst;
 * - "gemeten" (afstand tot het gematchte pad) alleen als er een pad is.
 */
export function bijdragenVanTeam(fixes, gematchtPad, { van = -Infinity, tot = Infinity } = {}) {
  const bruikbaar = (fixes ?? []).filter((f) => Number.isFinite(f?.lat) && Number.isFinite(f?.lon)
    && Number.isFinite(f?.accuracy) && f.accuracy >= 0 && Number.isFinite(f?.ts) && f.ts >= van && f.ts <= tot)
    .sort((a, b) => a.ts - b.ts);
  const schoon = dropJumps(bruikbaar);
  const afstand = gematchtPad ? afstandTotPad(gematchtPad) : null;
  const uit = new Map(), laatste = new Map();
  for (const f of schoon) {
    const { sleutel } = celVan(f.lat, f.lon);
    const vorige = laatste.get(sleutel);
    if (vorige != null && f.ts - vorige < UITDUN_MS) continue;
    laatste.set(sleutel, f.ts);
    let c = uit.get(sleutel);
    if (!c) { c = { n: 0, gemeld: BANDEN.map(() => 0), gemeten: BANDEN.map(() => 0) }; uit.set(sleutel, c); }
    c.n++;
    c.gemeld[bandVan(f.accuracy)]++;
    if (afstand) c.gemeten[bandVan(afstand(f))]++;
  }
  return uit;
}

/** Telt een bijdrage (één patrouille) op bij de vakken (Map sleutel → cel); `bijdragen` per vak +1. */
export function voegSamen(cellen, bijdrage) {
  for (const [sleutel, b] of bijdrage) {
    let c = cellen.get(sleutel);
    if (!c) {
      c = { sleutel, ...middenVan(sleutel), n: 0, bijdragen: 0, gemeld: BANDEN.map(() => 0), gemeten: BANDEN.map(() => 0) };
      cellen.set(sleutel, c);
    }
    c.n += b.n;
    c.bijdragen += 1;
    b.gemeld.forEach((x, i) => { c.gemeld[i] += x; });
    b.gemeten.forEach((x, i) => { c.gemeten[i] += x; });
  }
  return cellen;
}

/** Zichtbaar pas bij ≥ 3 patrouille-bijdragen en ≥ 30 metingen (M4). */
export function zichtbaar(cel) {
  return (cel?.bijdragen ?? 0) >= MIN_BIJDRAGEN && (cel?.n ?? 0) >= MIN_METINGEN;
}

const pcts = (xs) => {
  const s = xs.reduce((t, x) => t + x, 0);
  return s ? xs.map((x) => Math.round((100 * x) / s)) : null;
};

/** Vorm voor de API: alleen midden, aantal, aantal patrouille-bijdragen (p, Taak 5) en percentages; nooit sleutels of iets anders. */
export function celVoorApi(cel) {
  return { lat: cel.lat, lon: cel.lon, n: cel.n, p: cel.bijdragen, gemeld: pcts(cel.gemeld) ?? BANDEN.map(() => 0), gemeten: pcts(cel.gemeten) };
}
