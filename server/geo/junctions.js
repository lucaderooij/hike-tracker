// Kruispunten (checkpoints) op een route bepalen uit OSM-data (spec §5).
// Alle meetkunde in lokale XY-meters (projectie rond het eerste routepunt).
import { haversineM, makeProjector, segmentIntersection, polylineLengths, angleDiffDeg } from './geo.js';
import { buildGraph } from './osm.js';

const LOOK_M = 15;          // richting meten op 15 m voor/na de passage (koorde)
const ARM_TOL_DEG = 30;     // zie DECISIONS.md (35° scheidt een 10 m-parallelpad niet)
const CROSS_MIN_DEG = 25;
const FOLLOW_MAX_DEG = 25;
const SAME_PASSAGE_M = 30;
const NEAREST_SAMPLE_M = 8; // routepunten voor de "volgt de route een andere way?"-test
const NEAREST_MARGIN_M = 3;
const NODE_SNAP_M = 1;      // snijpunt binnen 1 m van een OSM-knoop = knoop (stap 1–4)
const CELL_M = 50;

const isGradeSeparated = (t = {}) => (t.bridge && t.bridge !== 'no') || (t.tunnel && t.tunnel !== 'no')
  || (t.layer !== undefined && Number(t.layer) !== 0);
const isRing = (t = {}) => t.junction === 'roundabout' || t.junction === 'circular';
const axisDiff = (a, b) => { const d = angleDiffDeg(a, b); return Math.min(d, 180 - d); };
const bearXY = (a, b) => ((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI + 360) % 360;
const distXY = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function ptSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return { dist: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}
const distPolyline = (p, pts) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, ptSeg(p, pts[i - 1], pts[i]).dist);
  return best;
};

/** Eenvoudig ruimtelijk raster voor items met een XY-bbox. */
function makeGrid() {
  const cells = new Map();
  const key = (i, j) => `${i},${j}`;
  const range = (lo, hi) => [Math.floor(lo / CELL_M), Math.floor(hi / CELL_M)];
  return {
    add(item, x1, y1, x2, y2) {
      const [i0, i1] = range(Math.min(x1, x2), Math.max(x1, x2)), [j0, j1] = range(Math.min(y1, y2), Math.max(y1, y2));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(item);
      }
    },
    query(x1, y1, x2, y2, pad = 0) {
      const out = new Set();
      const [i0, i1] = range(Math.min(x1, x2) - pad, Math.max(x1, x2) + pad), [j0, j1] = range(Math.min(y1, y2) - pad, Math.max(y1, y2) + pad);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const it of cells.get(key(i, j)) ?? []) out.add(it);
      return out;
    },
  };
}

/** Middelpunt van een (bijna) cirkelvormige ring: kleinste-kwadraten-cirkelfit (Kåsa); anders gemiddelde. */
function ringCentre(pts) {
  const n = pts.length;
  const m = pts.reduce((s, p) => ({ x: s.x + p.x / n, y: s.y + p.y / n }), { x: 0, y: 0 });
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const p of pts) {
    const u = p.x - m.x, v = p.y - m.y;
    suu += u * u; svv += v * v; suv += u * v;
    suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (n < 3 || Math.abs(det) < 1e-9) return m;
  const b1 = (suuu + suvv) / 2, b2 = (svvv + svuu) / 2;
  return { x: m.x + (b1 * svv - b2 * suv) / det, y: m.y + (suu * b2 - suv * b1) / det };
}

export function findJunctions(routePoints, overpassJson, opts = {}) {
  const tol = opts.matchToleranceM ?? 12;
  const mergeM = opts.mergeM ?? 5;
  if (!routePoints || routePoints.length < 2) return [];
  const { nodes, adj, ways } = buildGraph(overpassJson);
  const pr = makeProjector(routePoints[0]);
  const R = routePoints.map(pr.toXY);
  const cum = polylineLengths(routePoints);
  const total = cum.at(-1);
  const xy = new Map();
  const nodeXY = (id) => { if (!xy.has(id)) xy.set(id, pr.toXY(nodes.get(id))); return xy.get(id); };

  const segGrid = makeGrid();
  for (let i = 0; i < R.length - 1; i++) segGrid.add(i, R[i].x, R[i].y, R[i + 1].x, R[i + 1].y);
  const edgeGrid = makeGrid();
  for (const w of ways.values()) {
    for (let i = 1; i < w.nodeIds.length; i++) {
      const a = w.nodeIds[i - 1], b = w.nodeIds[i];
      if (a === b || !nodes.has(a) || !nodes.has(b)) continue;
      const A = nodeXY(a), B = nodeXY(b);
      edgeGrid.add({ w, a, b }, A.x, A.y, B.x, B.y);
    }
  }

  const pointAt = (d) => {
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const len = cum[i + 1] - cum[i];
    const f = len > 0 ? Math.max(0, Math.min(1, (d - cum[i]) / len)) : 0;
    return { x: R[i].x + f * (R[i + 1].x - R[i].x), y: R[i].y + f * (R[i + 1].y - R[i].y) };
  };
  const distToRoute = (p, dLo = -Infinity, dHi = Infinity) => {
    let best = Infinity;
    for (const i of segGrid.query(p.x, p.y, p.x, p.y, tol)) {
      if (cum[i + 1] < dLo || cum[i] > dHi) continue;
      best = Math.min(best, ptSeg(p, R[i], R[i + 1]).dist);
    }
    return best;
  };

  /** Passages langs punt p: aaneengesloten segmenten binnen tol; een routepunt verder dan tol splitst. */
  const passages = (p) => {
    const near = [...segGrid.query(p.x, p.y, p.x, p.y, tol)].sort((a, b) => a - b);
    const out = [];
    let cur = null, last = -2;
    for (const i of near) {
      const r = ptSeg(p, R[i], R[i + 1]);
      if (r.dist > tol) continue;
      const d = cum[i] + r.t * (cum[i + 1] - cum[i]);
      if (cur && i === last + 1 && distXY(R[i], p) <= tol) { if (r.dist < cur.dist) { cur.dist = r.dist; cur.d = d; } }
      else { cur = { d, dist: r.dist }; out.push(cur); }
      last = i;
    }
    return out;
  };

  /** Arm: loop 15 m langs de way vanaf `id` richting `nb`, door degree-2 knopen heen. → XY-punten */
  const walkArm = (id, nb) => {
    const pts = [nodeXY(id)];
    let prev = id, cur = nb, acc = 0;
    for (let guard = 0; guard < 1000; guard++) {
      const A = nodeXY(prev), B = nodeXY(cur), L = distXY(A, B);
      if (acc + L >= LOOK_M && L > 0) {
        const f = (LOOK_M - acc) / L;
        pts.push({ x: A.x + f * (B.x - A.x), y: A.y + f * (B.y - A.y) });
        return pts;
      }
      acc += L; pts.push(B);
      const next = adj.get(cur);
      if (!next || next.length !== 2 || cur === id) return pts;
      const nx = next.find((n) => n.neighbor !== prev);
      if (!nx) return pts;
      prev = cur; cur = nx.neighbor;
    }
    return pts;
  };

  /** Volgt de route hier eigenlijk een andere (bijna evenwijdige) way die duidelijk dichterbij ligt? */
  const followsOther = (armPts, armB, sample) => {
    const dArm = distPolyline(sample, armPts);
    let dBest = Infinity;
    for (const e of edgeGrid.query(sample.x, sample.y, sample.x, sample.y, tol)) {
      const A = nodeXY(e.a), B = nodeXY(e.b);
      if (axisDiff(bearXY(A, B), armB) >= FOLLOW_MAX_DEG) continue;
      dBest = Math.min(dBest, ptSeg(sample, A, B).dist);
    }
    return dArm > dBest + NEAREST_MARGIN_M;
  };

  // Rotondes: ways met junction=roundabout|circular die knopen delen → één ring (union-find)
  const ringWayList = [...ways.values()].filter((w) => isRing(w.tags));
  const parent = new Map(ringWayList.map((w) => [w.id, w.id]));
  const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
  const owner = new Map();
  for (const w of ringWayList) for (const n of w.nodeIds) {
    if (owner.has(n)) parent.set(find(w.id), find(owner.get(n))); else owner.set(n, w.id);
  }
  const rings = new Map();
  for (const w of ringWayList) {
    const r = find(w.id);
    if (!rings.has(r)) rings.set(r, { id: Infinity, ways: [] });
    const g = rings.get(r); g.ways.push(w); g.id = Math.min(g.id, w.id);
  }
  const ringNodes = new Set(owner.keys());

  const checkpoints = [];
  const suppress = []; // {p: XY, d}: hier tellen kruisingen (stap 5) niet

  // Stap 1–4: knopen met ≥ 3 armen
  for (const [id, arms] of adj) {
    if (arms.length < 3 || ringNodes.has(id)) continue;
    const N = nodeXY(id), node = nodes.get(id);
    const armPts = arms.map((a) => walkArm(id, a.neighbor));
    const armB = armPts.map((pts) => bearXY(N, pts.at(-1)));
    for (const { d } of passages(N)) {
      const hasIn = d - LOOK_M >= 0, hasOut = d + LOOK_M <= total;
      const inB = hasIn ? bearXY(N, pointAt(d - LOOK_M)) : null;  // omgekeerde inkomende richting
      const outB = hasOut ? bearXY(N, pointAt(d + LOOK_M)) : null;
      const sIn = d - NEAREST_SAMPLE_M >= 0 ? pointAt(d - NEAREST_SAMPLE_M) : null;
      const sOut = d + NEAREST_SAMPLE_M <= total ? pointAt(d + NEAREST_SAMPLE_M) : null;
      // best passende arm (kleinste hoek) als in-arm, daarna best passende ándere arm als uit-arm
      const bestArm = (b, s, skip) => {
        let best = -1, bestDiff = Infinity;
        arms.forEach((_, k) => {
          if (k === skip) return;
          const diff = angleDiffDeg(armB[k], b);
          if (diff <= ARM_TOL_DEG && diff < bestDiff && !(s && followsOther(armPts[k], armB[k], s))) { best = k; bestDiff = diff; }
        });
        return best;
      };
      const a = inB === null ? -1 : bestArm(inB, sIn, -1);
      const b = outB === null ? -1 : bestArm(outB, sOut, a);
      const ok = (inB === null || a >= 0) && (outB === null || b >= 0)
        && arms.some((arm, c) => c !== a && c !== b && arm.cls === 'countable');
      if (!ok) continue;
      suppress.push({ p: N, d });
      checkpoints.push({ lat: node.lat, lon: node.lon, routeDistanceM: d, source: 'osm-node', osmNodeId: id, osmWayId: null });
    }
  }

  // Stap 4b: rotondes
  for (const ring of rings.values()) {
    const ids = [...new Set(ring.ways.flatMap((w) => w.nodeIds))].filter((id) => nodes.has(id));
    const ringSet = new Set(ids);
    let perim = 0;
    for (const w of ring.ways) for (let i = 1; i < w.nodeIds.length; i++) perim += distXY(nodeXY(w.nodeIds[i - 1]), nodeXY(w.nodeIds[i]));
    const ps = ids.flatMap((id) => passages(nodeXY(id)).map((p) => ({ id, d: p.d }))).sort((a, b) => a.d - b.d);
    const groups = [];
    for (const p of ps) {
      const g = groups.at(-1);
      if (g && p.d - g.at(-1).d <= perim + 2 * tol) g.push(p); else groups.push([p]);
    }
    for (const g of groups) {
      for (const p of g) suppress.push({ p: nodeXY(p.id), d: p.d });
      const dLo = g[0].d - SAME_PASSAGE_M, dHi = g.at(-1).d + SAME_PASSAGE_M;
      const hasOther = ids.some((id) => (adj.get(id) ?? []).some((arm) => !ringSet.has(arm.neighbor)
        && arm.cls === 'countable' && distToRoute(walkArm(id, arm.neighbor).at(-1), dLo, dHi) > tol));
      if (!hasOther) continue;
      const c = pr.toLatLon(ringCentre(ids.map(nodeXY)));
      checkpoints.push({ lat: c.lat, lon: c.lon, routeDistanceM: g[0].d, source: 'roundabout', osmNodeId: null, osmWayId: ring.id });
    }
  }

  // Stap 5/5b: geometrische kruisingen (niet op OSM-knopen: die zijn voor stap 1–4)
  for (let i = 0; i < R.length - 1; i++) {
    if (cum[i + 1] - cum[i] === 0) continue;
    const segB = bearXY(R[i], R[i + 1]);
    for (const e of edgeGrid.query(R[i].x, R[i].y, R[i + 1].x, R[i + 1].y)) {
      if (e.w.cls !== 'countable' || isGradeSeparated(e.w.tags)) continue;
      const A = nodeXY(e.a), B = nodeXY(e.b);
      if (axisDiff(segB, bearXY(A, B)) <= CROSS_MIN_DEG) continue;
      const x = segmentIntersection(routePoints[i], routePoints[i + 1], nodes.get(e.a), nodes.get(e.b));
      if (!x) continue;
      if (x.ta > 1 - 1e-9 && i < R.length - 2) continue; // telt bij het volgende segment
      const P = pr.toXY(x);
      if (distXY(P, A) <= NODE_SNAP_M || distXY(P, B) <= NODE_SNAP_M) continue;
      const d = cum[i] + x.ta * (cum[i + 1] - cum[i]);
      if (suppress.some((s) => Math.abs(s.d - d) < SAME_PASSAGE_M && distXY(s.p, P) <= tol)) continue;
      // de way die de route hier volgt
      let follow = null, best = Infinity;
      for (const f of edgeGrid.query(P.x, P.y, P.x, P.y, tol)) {
        const r = ptSeg(P, nodeXY(f.a), nodeXY(f.b));
        if (r.dist > tol || r.dist >= best) continue;
        if (axisDiff(segB, bearXY(nodeXY(f.a), nodeXY(f.b))) >= FOLLOW_MAX_DEG) continue;
        best = r.dist; follow = f.w;
      }
      if (follow && isGradeSeparated(follow.tags)) continue;
      checkpoints.push({ lat: x.lat, lon: x.lon, routeDistanceM: d, source: 'crossing', osmNodeId: null, osmWayId: e.w.id });
    }
  }

  // Stap 6: sorteren, samenvoegen, nummeren
  checkpoints.sort((a, b) => a.routeDistanceM - b.routeDistanceM);
  const out = [];
  for (const c of checkpoints) {
    const prev = out.at(-1);
    if (prev && haversineM(prev, c) < mergeM && c.routeDistanceM - prev.routeDistanceM < SAME_PASSAGE_M) {
      if (prev.source === 'crossing' && c.source !== 'crossing') out[out.length - 1] = { ...c, routeDistanceM: prev.routeDistanceM };
      continue;
    }
    out.push(c);
  }
  return out.map((c, seq) => ({ seq, lat: c.lat, lon: c.lon, routeDistanceM: c.routeDistanceM, source: c.source, osmNodeId: c.osmNodeId, osmWayId: c.osmWayId }));
}
