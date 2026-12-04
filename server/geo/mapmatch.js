// Uitbreiding Taak 16: map-matching van een teamspoor op het loopbare wegennet (HMM/Viterbi), pure functies.
// Graaf zoals walkGraph/hike_graph: { nodes: [[lat, lon], …], edges: [[i, j, lengteM], …] } (ongericht).
//
// Werkwijze (geport uit de spike van Taak 15, scripts/spike-mapmatch.js):
// 1. Sprongen eruit en fixselectie zoals de gefilterde afstand (Taak 14, `cleanFixes`/`teamWindow`); ruis dempen met
//    `smoothFixes` (stilstand → één punt, anders mediaan ±3 s; niet over GPS-gaten heen); uitdunnen tot ≥ 10 m, keerpunten
//    blijven staan.
// 2. Kandidaten: projecties op wegsegmenten binnen 30 m (max. 8, één per segment), via een rasterindex.
// 3. Viterbi: emissie −½(d/σ)², overgang −|netwerkafstand − hemelsbreed|/β; netwerkafstand met een begrensde Dijkstra
//    (binaire heap). Geen overgang mogelijk of > 200 m hemelsbreed → nieuwe keten, verbonden met het kortste pad (A*).
// 4. Heen-en-weer-uitsteeksels door ruis (kandidaat schiet een kruispunt voorbij en komt terug) eruit, NIET-cascaderend:
//    alleen een uitsteeksel waarvan de totale heen-en-terug-lengte op de oorspronkelijke lijn ≤ 2·SPUR + 4 m is, en alleen
//    vanaf zijn voet (loopt de terugweg verder over de heenweg, dan is het de punt van een langere, echte heen-en-weer).
// Bruggen (GPS-gat > 60 s of ketenovergang) korter dan 5 m tellen niet als brug.
import { haversineM } from './geo.js';
import { shortestPath, Heap } from './shortestPath.js';
import { cleanFixes } from '../logic/distance.js';

export const PARAMS = { SEARCH_M: 30, MAX_CAND: 8, SIGMA_M: 10, BETA_M: 15, MIN_GAP_M: 10, SPUR_M: 30, BREAK_M: 200, GAP_MS: 60_000,
  STILL_WIN_MS: 60_000, STILL_R_M: 12, MEDIAN_MS: 3_000, TURN_M: 2, MIN_BRIDGE_M: 5,
  // Eindreview: plausibiliteit van 'over de weg' (tracking.matchedOf): meer punten zonder kandidaat of een langere match → GPS.
  MAX_NO_CAND_FRAC: 0.15, MAX_MATCH_RATIO: 1.25 };

/**
 * Ruis dempen vóór het matchen (fixes uit cleanFixes). Stilstaan: de fixes binnen ±60 s liggen gemiddeld (RMS) binnen
 * 12 m van hun zwaartepunt; elke aaneengesloten stilstand wordt één punt (zwaartepunt). Anders de mediaan per coördinaat
 * over ±3 s. Een verschuivingstoets zoals in Taak 14 ziet een keerpunt aan voor stilstaan en zou de punt van een echte
 * heen-en-weer wegmiddelen; een breder mediaanvenster kort die punt ook in.
 */
export function smoothFixes(good) {
  // Zelfde stuk (seg) en geen GPS-gat (> GAP_MS) tussen opeenvolgende fixes: vensters en stilstanden lopen niet over een gat.
  const joined = (k) => good[k + 1].seg === good[k].seg && good[k + 1].ts - good[k].ts <= PARAMS.GAP_MS;
  const around = (i, ms) => {
    const f = good[i]; let lo = i, hi = i;
    while (lo > 0 && joined(lo - 1) && good[lo - 1].ts >= f.ts - ms) lo--;
    while (hi < good.length - 1 && joined(hi) && good[hi + 1].ts <= f.ts + ms) hi++;
    return good.slice(lo, hi + 1);
  };
  const mean = (w) => ({ lat: w.reduce((t, x) => t + x.lat, 0) / w.length, lon: w.reduce((t, x) => t + x.lon, 0) / w.length });
  const med = (xs) => { xs.sort((p, q) => p - q); const m = xs.length >> 1; return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; };
  const still = good.map((f, i) => {
    const w = around(i, PARAMS.STILL_WIN_MS), c = mean(w);
    return w.length >= 3 && Math.sqrt(w.reduce((t, x) => t + haversineM(c, x) ** 2, 0) / w.length) <= PARAMS.STILL_R_M;
  });
  const out = good.map((f, i) => {
    const m = around(i, PARAMS.MEDIAN_MS);
    return { lat: med(m.map((x) => x.lat)), lon: med(m.map((x) => x.lon)), ts: f.ts, still: still[i] };
  });
  // Elke aaneengesloten stilstand wordt één punt: het zwaartepunt van die fixes.
  for (let i = 0; i < good.length;) {
    if (!still[i]) { i++; continue; }
    let j = i;
    while (j + 1 < good.length && still[j + 1] && joined(j)) j++;
    const c = mean(good.slice(i, j + 1));
    for (let k = i; k <= j; k++) Object.assign(out[k], c);
    i = j + 1;
  }
  return out;
}

const CELL = 50, M = 111_195;
const prepared = new WeakMap();
const ll = (q) => ({ lat: q[0], lon: q[1] });

function prepare(graph) {
  let G = prepared.get(graph);
  if (G) return G;
  const k = Math.cos((graph.nodes[0][0] * Math.PI) / 180);
  const xy = graph.nodes.map(([la, lo]) => [lo * k * M, la * M]);
  const adj = Array.from({ length: graph.nodes.length }, () => []);
  const grid = new Map();
  graph.edges.forEach(([a, b, len], e) => {
    adj[a].push(b, len); adj[b].push(a, len);
    const [x1, y1] = xy[a], [x2, y2] = xy[b];
    for (let cx = Math.floor(Math.min(x1, x2) / CELL); cx <= Math.floor(Math.max(x1, x2) / CELL); cx++) {
      for (let cy = Math.floor(Math.min(y1, y2) / CELL); cy <= Math.floor(Math.max(y1, y2) / CELL); cy++) {
        const key = cx * 1e6 + cy; let c = grid.get(key); if (!c) grid.set(key, (c = [])); c.push(e);
      }
    }
  });
  G = { graph, xy, adj, grid, toXY: (p) => [p.lon * k * M, p.lat * M] };
  prepared.set(graph, G);
  return G;
}

function candidates(G, p) {
  const [px, py] = G.toXY(p), seen = new Set(), out = [];
  const r = Math.ceil(PARAMS.SEARCH_M / CELL), cx0 = Math.floor(px / CELL), cy0 = Math.floor(py / CELL);
  for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
    for (let cy = cy0 - r; cy <= cy0 + r; cy++) {
      for (const e of G.grid.get(cx * 1e6 + cy) ?? []) {
        if (seen.has(e)) continue;
        seen.add(e);
        const [a, b, len] = G.graph.edges[e];
        const [ax, ay] = G.xy[a], [bx, by] = G.xy[b];
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
        const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
        if (d <= PARAMS.SEARCH_M) out.push({ e, a, b, t, len, d });
      }
    }
  }
  out.sort((x, y) => x.d - y.d);
  return out.slice(0, PARAMS.MAX_CAND);
}

const candPt = (G, c) => { const A = G.graph.nodes[c.a], B = G.graph.nodes[c.b]; return [A[0] + c.t * (B[0] - A[0]), A[1] + c.t * (B[1] - A[1])]; };

/** Begrensde Dijkstra (binaire heap) vanaf kandidaat c. */
function dijkstra(G, c, limit) {
  const dist = new Map(), prev = new Map(), done = new Set(), heap = new Heap();
  for (const [n, d] of [[c.a, c.t * c.len], [c.b, (1 - c.t) * c.len]]) {
    if (d < (dist.get(n) ?? Infinity)) { dist.set(n, d); prev.set(n, -1); heap.push(d, n); }
  }
  while (heap.size) {
    const [du, u] = heap.pop();
    if (du > limit) break;
    if (done.has(u)) continue;
    done.add(u);
    const a = G.adj[u];
    for (let i = 0; i < a.length; i += 2) {
      const v = a[i], nd = du + a[i + 1];
      if (nd <= limit && nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); heap.push(nd, v); }
    }
  }
  return { dist, prev };
}

function routeTo(from, D, to) {
  let d = Infinity, end = null;
  if (from.e === to.e) { d = Math.abs(from.t - to.t) * from.len; end = -1; }
  const ca = (D.dist.get(to.a) ?? Infinity) + to.t * to.len, cb = (D.dist.get(to.b) ?? Infinity) + (1 - to.t) * to.len;
  if (ca < d) { d = ca; end = to.a; }
  if (cb < d) { d = cb; end = to.b; }
  return { d, end };
}

function legNodes(G, D, end) {
  const out = [];
  if (end === -1) return out;
  for (let u = end; u !== -1 && u !== undefined; u = D.prev.get(u)) out.push(G.graph.nodes[u]);
  return out.reverse();
}

/** Afstand (m) van p tot het lijnstuk a–b, lokaal vlak benaderd. */
function segDistM(p, a, b) {
  const k = Math.cos((a[0] * Math.PI) / 180) * M;
  const bx = (b[1] - a[1]) * k, by = (b[0] - a[0]) * M, px = (p[1] - a[1]) * k, py = (p[0] - a[0]) * M;
  const L2 = bx * bx + by * by, t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

const lineLen = (l) => l.reduce((t, q, i) => t + (i ? haversineM(ll(l[i - 1]), ll(q)) : 0), 0);

/**
 * Heen-en-weer-uitsteeksels door ruis eruit, niet-cascaderend: gemeten op de oorspronkelijke lijn. Keert de lijn vanaf
 * punt i binnen 2·SPUR + 4 m (totale heen-en-terug-lengte) terug tot binnen 2 m van punt i, dan vervalt dat stuk.
 * Langere (echte) heen-en-weers blijven staan, ook al loopt de terugweg over dezelfde knopen.
 */
export function dropSpurs(line, spurM = PARAMS.SPUR_M) {
  const lim = 2 * spurM + 4, out = [];
  const passes = (p, j) => j > 0 && j < line.length && segDistM(p, line[j - 1], line[j]) < 2;
  // Loopt de lijn na het terugkeerpunt `back` nog verder terug over de heenweg vóór i? Getoetst tegen de heenweg als
  // lijn (de laatste RETRACE_M vóór i), bemonsterd per ≤ 2 m over de eerste AFTER_M na back (ruim, want de terugweg kan
  // nog even heen en weer gaan); niet tegen één hoekpunt, want de terugweg ligt (andere kandidaatpunten) zelden binnen
  // 2 m van precies dat punt.
  const RETRACE_M = 15, AFTER_M = 40;
  const retraces = (i, back) => {
    const out = [line[i]];
    for (let k = i - 1, L = 0; k >= 0 && L < RETRACE_M; k--) { L += haversineM(ll(line[k + 1]), ll(line[k])); out.push(line[k]); }
    if (out.length < 2) return false;
    const near = (q) => haversineM(ll(q), ll(line[i])) > 3 && out.some((_, k) => k > 0 && segDistM(q, out[k - 1], out[k]) < 3);
    for (let k = back + 1, L = 0; k < line.length && L < AFTER_M; k++) {
      const a = line[k - 1], b = line[k], d = haversineM(ll(a), ll(b)), n = Math.max(1, Math.ceil(d / 2));
      for (let s = 1; s <= n; s++) if (near([a[0] + (s / n) * (b[0] - a[0]), a[1] + (s / n) * (b[1] - a[1])])) return true;
      L += d;
    }
    return false;
  };
  for (let i = 0; i < line.length;) {
    out.push(line[i]);
    let back = -1, L = 0;
    for (let j = i + 1; j < line.length; j++) {
      L += haversineM(ll(line[j - 1]), ll(line[j]));
      if (L > lim) break;
      if (j >= i + 2 && passes(line[i], j)) back = j;
    }
    // Alleen vanaf de voet van het uitsteeksel: komt de terugweg ook langs het punt vóór i, dan is dit maar de punt van
    // een langere heen-en-weer (die blijft staan).
    const base = back > 0 && !retraces(i, back);
    i = base ? back : i + 1;
  }
  return out;
}

/**
 * @param graph wegennet; @param fixes ruwe fixes { lat, lon, ts, accuracy }; @param opts fixselectie zoals walkedDistanceM
 * ({ maxAccuracyM, fromTs, toTs }).
 * @returns {{ path: [number, number][], distanceM: number, bridges: [number, number][][],
 *   stats: { points: number, noCandidate: number, bridges: number } } | null} null zonder bruikbaar wegennet.
 */
export function matchTrack(graph, fixes, opts = {}) {
  if (!graph?.nodes?.length || !graph.edges?.length) return null;
  const G = prepare(graph);
  const pts = [];
  const { maxAccuracyM, fromTs = -Infinity, toTs = Infinity } = opts;
  const good = cleanFixes(fixes, maxAccuracyM);
  const src = smoothFixes(good).filter((f) => f.ts >= fromTs && f.ts <= toTs);
  // Uitdunnen tot ≥ 10 m; een keerpunt (het verste punt sinds het laatst bewaarde, waarna het spoor ≥ TURN_M terugloopt)
  // blijft ook staan, anders snijdt het uitdunnen de punt van een echte heen-en-weer af.
  // `gap`: vóór dit punt zat een GPS-gat (> 60 s zonder fix); niet te verwarren met stilstaan (valt samen tot één punt).
  let far = null, farD = 0, gap = false, prevTs = null;
  const keep = (p) => { pts.push({ ...p, gap }); gap = false; };
  for (const p of src) {
    if (prevTs != null && p.ts - prevTs > PARAMS.GAP_MS) gap = true;
    prevTs = p.ts;
    const last = pts.at(-1);
    if (!last) { keep(p); continue; }
    const d = haversineM(last, p);
    if (d >= PARAMS.MIN_GAP_M || gap) { keep(p); far = null; farD = 0; continue; }
    if (d > farD) { far = p; farD = d; continue; }
    if (PARAMS.TURN_M && farD >= PARAMS.TURN_M && farD - d >= PARAMS.TURN_M) { keep(far); farD = haversineM(far, p); far = p; }
  }
  let noCandidate = 0;
  const steps = [];
  for (const p of pts) { const cands = candidates(G, p); if (cands.length) steps.push({ p, cands }); else noCandidate++; }

  // Viterbi per keten.
  const chains = []; let cur = null;
  for (const s of steps) {
    const em = s.cands.map((c) => -0.5 * (c.d / PARAMS.SIGMA_M) ** 2);
    if (cur) {
      const prevS = cur.at(-1), gc = haversineM(prevS.p, s.p);
      if (gc <= PARAMS.BREAK_M) {
        const limit = 2 * gc + 100;
        const score = s.cands.map(() => -Infinity), back = s.cands.map(() => -1), legs = s.cands.map(() => null);
        prevS.cands.forEach((ci, i) => {
          if (prevS.score[i] === -Infinity) return;
          const D = dijkstra(G, ci, limit);
          s.cands.forEach((cj, j) => {
            const r = routeTo(ci, D, cj);
            if (!Number.isFinite(r.d)) return;
            const sc = prevS.score[i] - Math.abs(r.d - gc) / PARAMS.BETA_M + em[j];
            if (sc > score[j]) { score[j] = sc; back[j] = i; legs[j] = legNodes(G, D, r.end); }
          });
        });
        if (score.some(Number.isFinite)) { cur.push({ ...s, score, back, legs }); continue; }
      }
    }
    cur = [{ ...s, score: em, back: em.map(() => -1), legs: em.map(() => null) }];
    chains.push(cur);
  }

  // Terugwerken; gaten (> 60 s zonder punt) en ketenovergangen worden als brug gemarkeerd.
  const path = [], bridges = [];
  const addBridge = (b) => { if (lineLen(b) >= PARAMS.MIN_BRIDGE_M) bridges.push(b); };
  let distanceM = 0;
  for (const ch of chains) {
    const last = ch.at(-1).score;
    let j = last.indexOf(Math.max(...last));
    const rev = [];
    for (let k = ch.length - 1; k >= 0; k--) {
      const s = ch[k], c = s.cands[j], pt = candPt(G, c);
      rev.push(pt);
      if (k > 0) {
        const leg = s.legs[j], pj = s.back[j];
        if (s.p.gap) addBridge([candPt(G, ch[k - 1].cands[pj]), ...leg, pt]);
        rev.push(...[...leg].reverse());
        j = pj;
      }
    }
    const line = dropSpurs(rev.reverse());
    if (path.length) {
      const a = path.at(-1), b = line[0];
      const sp = shortestPath(graph, ll(a), ll(b));
      const bridge = sp ? sp.path : [a, b];
      distanceM += sp ? sp.distanceM : haversineM(ll(a), ll(b));
      addBridge(bridge);
      path.push(...bridge.slice(1, -1));
    }
    distanceM += lineLen(line);
    path.push(...line);
  }
  return { path, distanceM: Math.round(distanceM), bridges, stats: { points: pts.length, noCandidate, bridges: bridges.length } };
}
