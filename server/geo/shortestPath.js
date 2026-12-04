// Kortste pad over het loop-/fietsnetwerk (Uitbreiding Taak 10b). A* met binaire heap.
// Graaf (compact, zoals opgeslagen): { nodes: [[lat, lon], …], edges: [[i, j, lengteM], …] } — ongericht.
import { haversineM } from './geo.js';

export const MAX_SNAP_M = 150;
const prepared = new WeakMap();

function prepare(graph) {
  let g = prepared.get(graph);
  if (g) return g;
  const n = graph.nodes.length;
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b, len] of graph.edges) { adj[a].push(b, len); adj[b].push(a, len); }
  g = { nodes: graph.nodes, edges: graph.edges, adj };
  prepared.set(graph, g);
  return g;
}

/** Dichtstbijzijnd punt op een segment (lokale vlakke benadering). */
function snap(g, p) {
  const kx = Math.cos((p.lat * Math.PI) / 180);
  let best = null, bestD2 = Infinity;
  for (let e = 0; e < g.edges.length; e++) {
    const [a, b] = g.edges[e];
    const A = g.nodes[a], B = g.nodes[b];
    const ax = (A[1] - p.lon) * kx, ay = A[0] - p.lat, bx = (B[1] - p.lon) * kx, by = B[0] - p.lat;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    const x = ax + t * dx, y = ay + t * dy, d2 = x * x + y * y;
    if (d2 < bestD2) { bestD2 = d2; best = { e, a, b, t }; }
  }
  if (!best) return null;
  const A = g.nodes[best.a], B = g.nodes[best.b];
  const pt = [A[0] + best.t * (B[0] - A[0]), A[1] + best.t * (B[1] - A[1])];
  if (haversineM(p, { lat: pt[0], lon: pt[1] }) > MAX_SNAP_M) return null;
  const len = g.edges[best.e][2];
  return { ...best, pt, toA: best.t * len, toB: (1 - best.t) * len };
}

export class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const { k, v } = this; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const { k, v } = this; const topK = k[0], topV = v[0]; const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0; const n = k.length;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return [topK, topV];
  }
}

const ll = (n) => ({ lat: n[0], lon: n[1] });

/** @returns {{ path: [number, number][], distanceM: number } | null} */
export function shortestPath(graph, from, to) {
  if (!graph?.nodes?.length) return null;
  const g = prepare(graph);
  const s = snap(g, from), t = snap(g, to);
  if (!s || !t) return null;
  const goal = ll(t.pt);
  const h = (i) => haversineM(ll(g.nodes[i]), goal);
  const targetCost = new Map([[t.a, t.toA], [t.b, t.toB]]);
  // Begin en eind op hetzelfde segment: direct langs het segment.
  let best = s.e === t.e ? Math.abs(s.t - t.t) * g.edges[s.e][2] : Infinity, bestEnd = s.e === t.e ? -1 : null;
  const dist = new Map(), prev = new Map(), done = new Set(), heap = new Heap();
  for (const [node, c] of [[s.a, s.toA], [s.b, s.toB]]) {
    if (c < (dist.get(node) ?? Infinity)) { dist.set(node, c); prev.set(node, -1); heap.push(c + h(node), node); }
  }
  while (heap.size) {
    const [f, u] = heap.pop();
    if (f >= best) break;
    if (done.has(u)) continue;
    done.add(u);
    const du = dist.get(u);
    if (targetCost.has(u) && du + targetCost.get(u) < best) { best = du + targetCost.get(u); bestEnd = u; }
    const a = g.adj[u];
    for (let i = 0; i < a.length; i += 2) {
      const v = a[i], nd = du + a[i + 1];
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); heap.push(nd + h(v), v); }
    }
  }
  if (bestEnd === null) return null;
  const chain = [];
  for (let u = bestEnd; u !== -1 && bestEnd !== -1; u = prev.get(u)) chain.push(g.nodes[u]);
  chain.reverse();
  return { path: [s.pt, ...chain, t.pt], distanceM: best };
}
