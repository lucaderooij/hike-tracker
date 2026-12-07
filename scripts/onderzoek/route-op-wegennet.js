// Ronde 6 Taak 11: een getekende route op het wegennet leggen (onderzoeksmodule voor het wegennet-vervolg, variant W2).
// Vooraf vastgelegd in docs/DECISIONS.md ("Ronde 6 Taak 10" en "Ronde 6 Taak 11"): de parameters hieronder zijn bevroren
// voor de studieruns en worden daarna niet bijgesteld.
//
// Werkwijze:
// 1. De getekende lijn wordt om de PROEF_STAP_M bemonsterd; per monster de afstand tot de dichtste weg.
// 2. Monsters zonder weg binnen GEEN_WEG_M vormen "stukken zonder weg": die blijven precies zoals getekend.
// 3. Elk stuk mét weg wordt als nep-spoor (gelijkmatig om de ≥ MATCH_STAP_M langs de lijn, vaste tijdstap, nauwkeurigheid FIX_ACC_M)
//    door de map-matching van de app gehaald (server/geo/mapmatch.js matchTrack, PARAMS ongewijzigd); fixes op hemelsbrede afstand, eindpunt altijd als laatste fix.
// 4. De stukken worden in volgorde aan elkaar gezet; afwijkingM meet per monster de afstand van de getekende lijn tot de nieuwe.
import { matchTrack } from '../../server/geo/mapmatch.js';
import { makeProjector, haversineM } from '../../server/geo/geo.js';

export const PROEF_STAP_M = 2; // bemonstering van de getekende lijn (weg-toets en afwijking)
export const GEEN_WEG_M = 25; // geen weg binnen deze afstand → stuk blijft zoals getekend
export const MATCH_STAP_M = 10; // nep-fixes gelijkmatig om de ≥ 10 m langs de lijn hemelsbreed (= MIN_GAP_M van matchTrack, zie MARGE_M)
export const FIX_DT_MS = 10_000; // tijd tussen nep-fixes: mediaanvenster (± 3 s) raakt geen buren, snelheid ≤ 2 m/s
export const FIX_ACC_M = 5; // nauwkeurigheid van de nep-fixes (onder elke afkapgrens)
// matchTrack dunt uit op hemelsbrede afstand (haversine ≥ MIN_GAP_M = 10 m). De nep-fixes worden daarom gekozen op hemelsbrede
// afstand ≥ MATCH_STAP_M + MARGE_M tot de vorige fix (langs de lijn om de 1 m gezocht); het eindpunt is altijd de laatste fix en
// fixes ervóór die er hemelsbreed te dicht bij liggen vallen weg, zodat matchTrack niets uitdunt en het eind van elk stuk blijft.
export const MARGE_M = 0.05;
// Getekende hoekpunten met een knik ≥ KNIK_GR zijn altijd een fix (fixes ervóór die er hemelsbreed te dicht bij liggen vallen weg),
// zodat bochten en keerpunten niet worden afgesneden. Een stukje < MATCH_STAP_M na de laatste knik kan op die knik eindigen
// (matchTrack mag het eindpunt dan op de weg vóór de knik leggen).
export const KNIK_GR = 20;

function lijnXY(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const at = (s) => {
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1], b = pts[i] ?? a, L = cum[i] - cum[i - 1];
    const t = L ? Math.max(0, Math.min(1, (s - cum[i - 1]) / L)) : 0;
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  };
  return { length: cum.at(-1), at };
}
function segD(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
/** Rasterindex over segmenten [a, b] (XY) → afstand tot het dichtstbijzijnde segment binnen maxM (anders Infinity). */
function segIndex(segs, cell = 50) {
  const grid = new Map();
  segs.forEach(([a, b], k) => {
    for (let cx = Math.floor(Math.min(a.x, b.x) / cell); cx <= Math.floor(Math.max(a.x, b.x) / cell); cx++) {
      for (let cy = Math.floor(Math.min(a.y, b.y) / cell); cy <= Math.floor(Math.max(a.y, b.y) / cell); cy++) {
        const key = `${cx},${cy}`; let c = grid.get(key); if (!c) grid.set(key, (c = [])); c.push(k);
      }
    }
  });
  return (p, maxM) => {
    const r = Math.ceil(maxM / cell), cx0 = Math.floor(p.x / cell), cy0 = Math.floor(p.y / cell);
    let best = Infinity;
    for (let cx = cx0 - r; cx <= cx0 + r; cx++) for (let cy = cy0 - r; cy <= cy0 + r; cy++) {
      for (const k of grid.get(`${cx},${cy}`) ?? []) best = Math.min(best, segD(p, segs[k][0], segs[k][1]));
    }
    return best <= maxM ? best : Infinity;
  };
}
const kwantiel = (xs, q) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * @param route [{ lat, lon }] (of [[lat, lon]]) — de getekende route
 * @param graph { nodes: [[lat, lon]], edges: [[i, j, lengteM]] } zoals walkGraph
 * @returns {{ route: {lat:number, lon:number}[], afwijkingM: { mediaan, p95, max }, stukkenZonderWeg: number }}
 */
export function legOpWegennet(route, graph) {
  const pts = route.map((p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : { lat: p.lat, lon: p.lon }));
  if (pts.length < 2 || !graph?.edges?.length) return { route: pts, afwijkingM: { mediaan: 0, p95: 0, max: 0 }, stukkenZonderWeg: 0 };
  const P = makeProjector(pts[0]);
  const xy = pts.map(P.toXY);
  const R = lijnXY(xy);
  const wegAfstand = segIndex(graph.edges.map(([a, b]) => [P.toXY({ lat: graph.nodes[a][0], lon: graph.nodes[a][1] }),
    P.toXY({ lat: graph.nodes[b][0], lon: graph.nodes[b][1] })]));

  // 1–2. Monsters en stukken met / zonder weg (op routeafstand s).
  const n = Math.max(1, Math.ceil(R.length / PROEF_STAP_M));
  const monsters = Array.from({ length: n + 1 }, (_, k) => { const s = (R.length * k) / n; return { s, p: R.at(s) }; });
  const stukken = [];
  for (const m of monsters) {
    const weg = wegAfstand(m.p, GEEN_WEG_M) !== Infinity;
    const laatste = stukken.at(-1);
    if (laatste && laatste.weg === weg) laatste.tot = m.s; else stukken.push({ weg, van: m.s, tot: m.s });
  }
  // Grenzen tussen stukken in het midden tussen de monsters leggen, zodat de stukken aansluiten.
  for (let i = 1; i < stukken.length; i++) { const g = (stukken[i - 1].tot + stukken[i].van) / 2; stukken[i - 1].tot = g; stukken[i].van = g; }

  // Getekende hoekpunten tussen s0 en s1 (inclusief de eindpunten op s0 en s1).
  const cum = [0];
  for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i].x - xy[i - 1].x, xy[i].y - xy[i - 1].y));
  const knikS = [];
  for (let i = 1; i < xy.length - 1; i++) {
    const a = Math.atan2(xy[i].y - xy[i - 1].y, xy[i].x - xy[i - 1].x), b = Math.atan2(xy[i + 1].y - xy[i].y, xy[i + 1].x - xy[i].x);
    let d = Math.abs(b - a) * 180 / Math.PI; if (d > 180) d = 360 - d;
    if (d >= KNIK_GR && cum[i] > cum[i - 1] && cum[i + 1] > cum[i]) knikS.push(cum[i]);
  }
  const getekendStuk = (s0, s1) => [R.at(s0), ...xy.filter((_, i) => cum[i] > s0 && cum[i] < s1), R.at(s1)];

  // 3. Stukken met weg matchen.
  const uit = [];
  const voegToe = (lijn) => { for (const q of lijn) { const v = uit.at(-1); if (!v || Math.hypot(q.x - v.x, q.y - v.y) > 0.01) uit.push(q); } };
  for (const st of stukken) {
    const L = st.tot - st.van;
    if (!st.weg || L < MATCH_STAP_M) { voegToe(getekendStuk(st.van, st.tot)); continue; }
    const ok = (a, b) => haversineM(a, b) >= MATCH_STAP_M + MARGE_M;
    const gekozen = [P.toLatLon(R.at(st.van))];
    // Een knik of het eind verdringt gewone fixes die te dicht ervóór liggen, maar geen eerdere knik (dicht opeen liggende knikken,
    // zoals een getekende rotonde: de tweede vervalt; het eind verdringt wel een knik).
    const vast = new Set([gekozen[0]]);
    const verplicht = (q, isEind = false) => {
      while (gekozen.length > 1 && !ok(gekozen.at(-1), q) && (isEind || !vast.has(gekozen.at(-1)))) gekozen.pop();
      if (ok(gekozen.at(-1), q)) { gekozen.push(q); vast.add(q); }
    };
    const knikken = knikS.filter((s) => s > st.van && s < st.tot);
    let ki = 0;
    for (let s = st.van + 1; s < st.tot; s += 1) {
      while (ki < knikken.length && knikken[ki] <= s) verplicht(P.toLatLon(R.at(knikken[ki++])));
      const q = P.toLatLon(R.at(s)); if (ok(gekozen.at(-1), q)) gekozen.push(q);
    }
    const eind = P.toLatLon(R.at(st.tot));
    verplicht(eind, true);
    if (gekozen.length < 2 || gekozen.at(-1) !== eind) { voegToe(getekendStuk(st.van, st.tot)); continue; }
    const fixes = gekozen.map((l, i) => ({ lat: l.lat, lon: l.lon, ts: i * FIX_DT_MS, accuracy: FIX_ACC_M }));
    const m = matchTrack(graph, fixes);
    if (!m?.path?.length) { voegToe(getekendStuk(st.van, st.tot)); continue; }
    voegToe(m.path.map(([lat, lon]) => P.toXY({ lat, lon })));
  }

  // 4. Afwijking van de getekende lijn tot de nieuwe lijn, per monster.
  const uitAfstand = segIndex(uit.slice(1).map((q, i) => [uit[i], q]));
  const d = monsters.map((m) => { let x = uitAfstand(m.p, 60); if (x === Infinity) x = uitAfstand(m.p, 2000); return x; });
  return {
    route: uit.map((q) => { const l = P.toLatLon(q); return { lat: Math.round(l.lat * 1e7) / 1e7, lon: Math.round(l.lon * 1e7) / 1e7 }; }),
    afwijkingM: { mediaan: r1(kwantiel(d, 0.5)), p95: r1(kwantiel(d, 0.95)), max: r1(Math.max(...d)) },
    stukkenZonderWeg: stukken.filter((s) => !s.weg).length,
  };
}
