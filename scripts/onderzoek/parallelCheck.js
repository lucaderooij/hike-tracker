// Ronde 4 Taak 7 (H7, O7.1–O7.3): prototype van de parallelle-wegencheck. Alleen onderzoek; de app (server/) verandert niet.
//
// Idee: de ruimere straal en de ruimere routematch van gpsAdaptief ("aan") gelden voor een fix alleen als er GEEN andere loopbare
// weg dichter bij die fix ligt dan de route. Ligt er wel zo'n weg, dan geldt voor die fix het vaste gedrag ("uit").
// Gang-regel (O7.2): een weg die binnen GANG_M van de route ongeveer evenwijdig loopt (hoekverschil < GANG_HOEK_GR) hoort bij
// dezelfde "gang" (stoep, fietspad of rijbaan naast de route) en telt dus niet als andere weg.
//
// Alles in lokale meters (equirectangulaire projectie rond een vast punt; fout < 0,1 % binnen enkele km).
import { isWalkable } from '../../server/services/walkGraph.js';

export const GANG_M = 12;
export const GANG_HOEK_GR = 20;
export const OP_ROUTE_M = 3; // wegstuk met beide uiteinden ≤ 3 m van de route = de route zelf
const CEL_M = 50;
const RAD = Math.PI / 180;

export function projectie(origin) {
  const kx = 111320 * Math.cos(origin.lat * RAD), ky = 110574;
  return { xy: (p) => ({ x: (p.lon - origin.lon) * kx, y: (p.lat - origin.lat) * ky }) };
}

/** Afstand punt p tot lijnstuk a–b (lokale meters) en de projectieparameter t ∈ [0, 1]. */
export function puntTotStuk(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return { d: Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by), t };
}

/** Hoekverschil tussen twee lijnstukken zonder richting (0–90°). */
export function hoekVerschil(s1, s2) {
  const h = (s) => Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
  let d = Math.abs(h(s1) - h(s2)) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return d / RAD;
}

/**
 * Gang-regel (pure functie, ook voor Taak 8 `hmm+gang`): horen wegstuk w en routestuk r bij dezelfde gang?
 * Ja als ze ongeveer evenwijdig lopen (hoekverschil < maxHoekGr), naast elkaar liggen (de loodrechte projecties van w op de lijn van r
 * overlappen met r over een stuk > 0) en de kleinste afstand tussen de twee stukken ≤ maxM is.
 * Een kruisende weg heeft een groot hoekverschil en hoort er dus nooit bij.
 * s = { a: {x, y}, b: {x, y} } in meters.
 */
export function zelfdeGang(w, r, { maxM = GANG_M, maxHoekGr = GANG_HOEK_GR } = {}) {
  if (hoekVerschil(w, r) >= maxHoekGr) return false;
  const bx = r.b.x - r.a.x, by = r.b.y - r.a.y, L2 = bx * bx + by * by;
  if (!L2) return false;
  const t = (p) => ((p.x - r.a.x) * bx + (p.y - r.a.y) * by) / L2;
  const t0 = Math.min(t(w.a), t(w.b)), t1 = Math.max(t(w.a), t(w.b));
  if (Math.min(1, t1) - Math.max(0, t0) <= 0) return false;
  const d = Math.min(puntTotStuk(w.a, r.a, r.b).d, puntTotStuk(w.b, r.a, r.b).d, puntTotStuk(r.a, w.a, w.b).d, puntTotStuk(r.b, w.a, w.b).d);
  return d <= maxM;
}

/** Rasterindex over lijnstukken. */
function raster(stukken) {
  const cellen = new Map();
  const k = (i, j) => `${i},${j}`;
  stukken.forEach((s, n) => {
    const i0 = Math.floor(Math.min(s.a.x, s.b.x) / CEL_M), i1 = Math.floor(Math.max(s.a.x, s.b.x) / CEL_M);
    const j0 = Math.floor(Math.min(s.a.y, s.b.y) / CEL_M), j1 = Math.floor(Math.max(s.a.y, s.b.y) / CEL_M);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = cellen.get(k(i, j)); c ? c.push(n) : cellen.set(k(i, j), [n]); }
  });
  /** Stukken in de cellen rond p binnen straal r (kandidaten; afstand zelf nog controleren). */
  const rond = (p, r) => {
    const uit = new Set();
    for (let i = Math.floor((p.x - r) / CEL_M); i <= Math.floor((p.x + r) / CEL_M); i++)
      for (let j = Math.floor((p.y - r) / CEL_M); j <= Math.floor((p.y + r) / CEL_M); j++) for (const n of cellen.get(k(i, j)) ?? []) uit.add(n);
    return uit;
  };
  return { rond, cellen: cellen.size };
}

/**
 * Bouwt de check voor één route. wegen: Overpass-JSON (zelfde vorm als walkGraph/osm_cache), route: [{lat, lon}].
 * → { andereWegDichter(fix, { gang }) → boolean, stats }
 * Wegen: loopbaar volgens isWalkable (walkGraph van de app). Wegstukken op de route zelf (beide uiteinden ≤ OP_ROUTE_M) tellen niet.
 * Met gang: wegstukken die met het dichtstbijzijnde routestuk dezelfde gang vormen, tellen ook niet.
 */
export function maakCheck(wegen, route) {
  const P = projectie(route[0]);
  const R = route.map(P.xy);
  const routeStukken = [];
  for (let i = 1; i < R.length; i++) if (R[i].x !== R[i - 1].x || R[i].y !== R[i - 1].y) routeStukken.push({ a: R[i - 1], b: R[i] });
  const ri = raster(routeStukken);
  const routeAfst = (p, zoekM = 200, maxM = Infinity) => {
    let best = { d: Infinity, s: null };
    for (let r = zoekM; ; r *= 4) {
      for (const n of ri.rond(p, r)) { const q = puntTotStuk(p, routeStukken[n].a, routeStukken[n].b); if (q.d < best.d) best = { d: q.d, s: routeStukken[n] }; }
      if (best.d <= r || r > 1e5 || r >= maxM) return best;
    }
  };
  const stukken = [];
  for (const el of wegen?.elements ?? []) {
    if (el.type !== 'way' || !el.geometry || !isWalkable(el.tags ?? {})) continue;
    for (let k = 1; k < el.geometry.length; k++) {
      const a = P.xy(el.geometry[k - 1]), b = P.xy(el.geometry[k]);
      if (a.x === b.x && a.y === b.y) continue;
      if (routeAfst(a, 20, 20).d <= OP_ROUTE_M && routeAfst(b, 20, 20).d <= OP_ROUTE_M) continue; // de route zelf
      const ra = routeAfst({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 50, 50);
      // gang vooraf bepalen tegen de routestukken in de buurt (niet alleen het dichtstbijzijnde: bij een bocht kan dat het verkeerde zijn)
      let gang = false;
      if (ra.d <= GANG_M + 30) for (const n of ri.rond({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, GANG_M + 30)) if (zelfdeGang({ a, b }, routeStukken[n])) { gang = true; break; }
      stukken.push({ a, b, gang });
    }
  }
  const wi = raster(stukken);
  function andereWegDichter(fix, { gang = false } = {}) {
    const p = P.xy(fix);
    const dR = routeAfst(p).d;
    for (const n of wi.rond(p, dR)) {
      const s = stukken[n];
      if (gang && s.gang) continue;
      if (puntTotStuk(p, s.a, s.b).d < dR) return true;
    }
    return false;
  }
  return { andereWegDichter, routeAfst: (fix) => routeAfst(P.xy(fix)).d,
    stats: { wegstukken: stukken.length, gangStukken: stukken.filter((s) => s.gang).length, routeStukken: routeStukken.length, cellen: wi.cellen + ri.cellen } };
}

/**
 * Beslissing per fix voor de variant: mag de verruiming van gpsAdaptief gelden? check = maakCheck(…) of null.
 * Zonder wegennet (check null): terugval op het huidige gedrag (verruiming zoals de instelling zegt).
 */
export function magVerruimen(check, fix, { gang = false } = {}) {
  if (!check) return true;
  return !check.andereWegDichter(fix, { gang });
}
