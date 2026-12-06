// Ronde 4 Taak 3: wegennet als graaf, kortste paden en de deterministische keuze van een rondroute per gebied.
// De route wordt één keer gekozen (maak-fixtures.js) en in de fixture bewaard; checkpoints komen bij het laden uit
// server/geo/junctions.js.
import { buildGraph } from '../../server/geo/osm.js';
import { Heap } from '../../server/geo/shortestPath.js';
import { findJunctions } from '../../server/geo/junctions.js';
import { projector } from '../vergelijk-adaptief.js';

/**
 * Graaf in lokale meters. → { P, ids, xy: [{x,y}], ll: [{lat,lon}], adj: [[{j, e}]], edges: [{a, b, len, cls, wayId, tags}] }
 * cls zoals buildGraph: 'countable' (gewone weg/pad) of 'uncountable' (stoep, oversteek, privé, …).
 */
export function maakGraaf(wegen, origin) {
  const { nodes, adj } = buildGraph(wegen);
  const P = projector(origin);
  const wayTags = new Map();
  for (const el of wegen.elements) if (el.type === 'way') wayTags.set(el.id, el.tags ?? {});
  const ids = [...nodes.keys()].sort((a, b) => a - b);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const ll = ids.map((id) => nodes.get(id));
  const xy = ll.map(P.xy);
  const A = ids.map(() => []), edges = [];
  for (const id of ids) {
    const a = idx.get(id);
    for (const arm of adj.get(id) ?? []) {
      const b = idx.get(arm.neighbor);
      if (b == null || b <= a) continue;
      const e = edges.length;
      edges.push({ a, b, len: Math.hypot(xy[a].x - xy[b].x, xy[a].y - xy[b].y), cls: arm.cls, wayId: arm.wayId, tags: wayTags.get(arm.wayId) ?? {} });
      A[a].push({ j: b, e }); A[b].push({ j: a, e });
    }
  }
  return { P, ids, xy, ll, adj: A, edges };
}

/** Dijkstra van knoop s naar t; gewicht(e) → kosten (Infinity = verboden). → { knopen: [i…], randen: [e…], kosten } | null */
export function dijkstra(G, s, t, gewicht = (e) => G.edges[e].len) {
  const dist = new Float64Array(G.xy.length).fill(Infinity), via = new Int32Array(G.xy.length).fill(-1);
  const h = new Heap(); dist[s] = 0; h.push(0, s);
  while (h.size) {
    const [d, u] = h.pop();
    if (d > dist[u]) continue;
    if (u === t) break;
    for (const { j, e } of G.adj[u]) {
      const w = gewicht(e); if (!Number.isFinite(w)) continue;
      if (d + w < dist[j]) { dist[j] = d + w; via[j] = e; h.push(d + w, j); }
    }
  }
  if (!Number.isFinite(dist[t])) return null;
  const knopen = [t], randen = [];
  for (let u = t; u !== s;) { const e = via[u]; randen.push(e); u = G.edges[e].a === u ? G.edges[e].b : G.edges[e].a; knopen.push(u); }
  return { knopen: knopen.reverse(), randen: randen.reverse(), kosten: dist[t] };
}

/** Dichtstbijzijnde knoop (met een rand die aan filter voldoet). */
export function dichtsteKnoop(G, p, filter = () => true) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < G.xy.length; i++) {
    if (!G.adj[i].some(({ e }) => filter(e))) continue;
    const d = Math.hypot(G.xy[i].x - p.x, G.xy[i].y - p.y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

const ZWAAR = new Set(['primary', 'secondary', 'primary_link', 'secondary_link']);
/** Wegen waarover een rondroute mag: telbare wegen, geen trappen of ladders. */
export const routeRand = (G) => (e) => G.edges[e].cls === 'countable' && !['steps', 'bus_guideway', 'raceway'].includes(G.edges[e].tags.highway);

/**
 * Deterministische zoektocht naar een rondroute van 4–6 km met 15–25 kruispunt-checkpoints.
 * Voor kruispuntboete kp ∈ {0, 60, 150, 400, 1000} m, k ∈ {4, 5, 3} tussenpunten op een cirkel met straal r (300–700 m, stap 50) en
 * draaiing θ (0 tot 360/k°, stap 30), in de grootste samenhangende component van het wegennet:
 * kortste paden tussen opeenvolgende punten (al gebruikte randen × 4, grote wegen × 2, + kp per kruising met ≥ 3 armen). Toegestaan: lengte 4–6 km,
 * 15–25 checkpoints, ≤ 15 % dubbel gelopen, ≥ 120 m binnen de rand van het vak. Score: |cps − 20| · 100 + |lengte − 5000| / 10
 * + dubbel · 2000; de laagste wint (bij gelijke score de eerste in de vaste volgorde).
 */
export function zoekRondroute(wegen, midden, bbox) {
  const G = maakGraaf(wegen, midden);
  const ok = routeRand(G);
  const P = G.P, randXY = { x0: P.xy({ lat: midden.lat, lon: bbox.west }).x + 120, x1: P.xy({ lat: midden.lat, lon: bbox.east }).x - 120,
    y0: P.xy({ lat: bbox.south, lon: midden.lon }).y + 120, y1: P.xy({ lat: bbox.north, lon: midden.lon }).y - 120 };
  // alleen de grootste samenhangende component (losse stukjes wegennet aan de rand van het vak tellen niet)
  const comp = new Int32Array(G.xy.length).fill(-1); let grootste = -1, nGrootste = 0;
  for (let s0 = 0, c = 0; s0 < G.xy.length; s0++) {
    if (comp[s0] >= 0) continue; const st = [s0]; comp[s0] = c; let n = 0;
    while (st.length) { const u = st.pop(); n++; for (const { j, e } of G.adj[u]) if (ok(e) && comp[j] < 0) { comp[j] = c; st.push(j); } }
    if (n > nGrootste) { nGrootste = n; grootste = c; } c++;
  }
  const inComp = (e) => ok(e) && comp[G.edges[e].a] === grootste;
  const graad = G.adj.map((arms) => arms.filter(({ e }) => inComp(e)).length);
  let best = null; let getest = 0; const reden = { punten: 0, geenPad: 0, lengte: 0, dubbel: 0, rand: 0, checkpoints: [] };
  for (const kp of [0, 60, 150, 400, 1000]) for (const k of [4, 5, 3]) for (let r = 300; r <= 700; r += 50) for (let th = 0; th < 360 / k; th += 30) {
    const wp = [];
    for (let i = 0; i < k; i++) {
      const a = ((th + (360 * i) / k) * Math.PI) / 180;
      wp.push(dichtsteKnoop(G, { x: r * Math.cos(a), y: r * Math.sin(a) }, inComp));
    }
    if (new Set(wp).size < k) { reden.punten++; continue; }
    const gebruikt = new Map(); const knopen = [wp[0]]; let mislukt = false;
    for (let i = 0; i < k; i++) {
      const p = dijkstra(G, wp[i], wp[(i + 1) % k], (e) => (inComp(e) ? G.edges[e].len * (ZWAAR.has(G.edges[e].tags.highway) ? 2 : 1) * (gebruikt.has(e) ? 4 : 1)
        + kp * ((graad[G.edges[e].a] >= 3) + (graad[G.edges[e].b] >= 3)) / 2 : Infinity));
      if (!p) { mislukt = true; break; }
      for (const e of p.randen) gebruikt.set(e, (gebruikt.get(e) ?? 0) + 1);
      knopen.push(...p.knopen.slice(1));
    }
    if (mislukt) { reden.geenPad++; continue; }
    let len = 0, dubbel = 0;
    for (const [e, n] of gebruikt) { len += G.edges[e].len * n; if (n > 1) dubbel += G.edges[e].len * (n - 1); }
    if (len < 4000 || len > 6000) { reden.lengte++; continue; }
    if (dubbel / len > 0.15) { reden.dubbel++; continue; }
    if (knopen.some((i) => G.xy[i].x < randXY.x0 || G.xy[i].x > randXY.x1 || G.xy[i].y < randXY.y0 || G.xy[i].y > randXY.y1)) { reden.rand++; continue; }
    const route = knopen.map((i) => G.ll[i]);
    getest++;
    const n = findJunctions(route, wegen, { matchToleranceM: 12, mergeM: 5 }).length;
    if (n < 15 || n > 25) { reden.checkpoints.push(n); continue; }
    const score = Math.abs(n - 20) * 100 + Math.abs(len - 5000) / 10 + (dubbel / len) * 2000;
    if (!best || score < best.score) best = { score, route, kp, k, r, th, lengteM: len, checkpoints: n, dubbel: dubbel / len };
  }
  if (!best) throw new Error(`geen geschikte rondroute gevonden (${getest} kandidaten getest; ${JSON.stringify({ ...reden, checkpoints: [Math.min(...reden.checkpoints), Math.max(...reden.checkpoints)] })})`);
  return best;
}
