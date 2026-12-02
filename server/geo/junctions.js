// Kruispunten (checkpoints) op een route bepalen uit OSM-data (spec §5).
import { haversineM, makeProjector, segmentIntersection, polylineLengths, bearingDeg, angleDiffDeg } from './geo.js';
import { buildGraph } from './osm.js';

const LOOK_M = 15;          // richting meten op 15 m voor/na de passage
const ARM_TOL_DEG = 30;     // zie DECISIONS.md (brief: 35°, scheidt 10 m-parallelpad niet)
const CROSS_MIN_DEG = 25;
const FOLLOW_MAX_DEG = 25;
const SAME_PASSAGE_M = 30;
const CELL_M = 50;

const isGradeSeparated = (t = {}) => (t.bridge && t.bridge !== 'no') || (t.tunnel && t.tunnel !== 'no')
  || (t.layer !== undefined && Number(t.layer) !== 0);
const isRing = (t = {}) => t.junction === 'roundabout' || t.junction === 'circular';
const axisDiff = (a, b) => { const d = angleDiffDeg(a, b); return Math.min(d, 180 - d); };

function ptSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return { dist: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}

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

  // Routesegmenten in een raster
  const segGrid = makeGrid();
  for (let i = 0; i < R.length - 1; i++) segGrid.add(i, R[i].x, R[i].y, R[i + 1].x, R[i + 1].y);

  const pointAt = (d) => {
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const len = cum[i + 1] - cum[i];
    const f = len > 0 ? Math.max(0, Math.min(1, (d - cum[i]) / len)) : 0;
    return { lat: routePoints[i].lat + f * (routePoints[i + 1].lat - routePoints[i].lat), lon: routePoints[i].lon + f * (routePoints[i + 1].lon - routePoints[i].lon) };
  };
  const distToRoute = (p, dLo = -Infinity, dHi = Infinity) => {
    let best = Infinity;
    for (const i of segGrid.query(p.x, p.y, p.x, p.y, tol)) {
      if (cum[i + 1] < dLo || cum[i] > dHi) continue;
      best = Math.min(best, ptSeg(p, R[i], R[i + 1]).dist);
    }
    return best;
  };

  /** Passages van de route langs een punt: aaneengesloten segmenten binnen tol → [{d, dist}] */
  const passages = (p) => {
    const near = [...segGrid.query(p.x, p.y, p.x, p.y, tol)].sort((a, b) => a - b);
    const out = [];
    let cur = null, last = -2;
    for (const i of near) {
      const r = ptSeg(p, R[i], R[i + 1]);
      if (r.dist > tol) continue;
      const d = cum[i] + r.t * (cum[i + 1] - cum[i]);
      if (cur && i === last + 1) { if (r.dist < cur.dist) { cur.dist = r.dist; cur.d = d; } }
      else { cur = { d, dist: r.dist }; out.push(cur); }
      last = i;
    }
    return out;
  };

  // Punt op de arm: 15 m langs de kant naar de buur, of de buur als die dichterbij ligt
  const armPoint = (id, nb) => {
    const a = nodeXY(id), b = nodeXY(nb), L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L <= LOOK_M) return b;
    return { x: a.x + (b.x - a.x) * LOOK_M / L, y: a.y + (b.y - a.y) * LOOK_M / L };
  };

  const ringWays = [...ways.values()].filter((w) => isRing(w.tags));
  const ringNodes = new Set(ringWays.flatMap((w) => w.nodeIds));

  const checkpoints = [];
  const suppress = []; // {lat, lon, d}: punten waar kruisingen (stap 5) niet meer tellen

  // Stap 1–4: knopen met ≥ 3 armen
  for (const [id, arms] of adj) {
    if (arms.length < 3 || ringNodes.has(id)) continue;
    const node = nodes.get(id);
    for (const { d } of passages(nodeXY(id))) {
      const inB = d - LOOK_M >= 0 ? (bearingDeg(pointAt(d - LOOK_M), node) + 180) % 360 : null;
      const outB = d + LOOK_M <= total ? bearingDeg(node, pointAt(d + LOOK_M)) : null;
      const bear = arms.map((a) => bearingDeg(node, nodes.get(a.neighbor)));
      const fits = (k, b) => b === null || angleDiffDeg(bear[k], b) <= ARM_TOL_DEG;
      let ok = false;
      for (let a = 0; a < arms.length && !ok; a++) {
        if (!fits(a, inB)) continue;
        for (let b = 0; b < arms.length && !ok; b++) {
          if (b === a || !fits(b, outB)) continue;
          ok = arms.some((arm, c) => c !== a && c !== b && arm.cls === 'countable');
        }
      }
      if (!ok) continue;
      checkpoints.push({ lat: node.lat, lon: node.lon, routeDistanceM: d, source: 'osm-node', osmNodeId: id, osmWayId: null });
      suppress.push({ ...node, d });
    }
  }

  // Stap 4b: rotondes
  for (const w of ringWays) {
    const ids = [...new Set(w.nodeIds)];
    const ps = ids.flatMap((id) => passages(nodeXY(id)).map((p) => ({ id, d: p.d }))).sort((a, b) => a.d - b.d);
    let perim = 0;
    for (let i = 1; i < w.nodeIds.length; i++) perim += haversineM(nodes.get(w.nodeIds[i - 1]), nodes.get(w.nodeIds[i]));
    const groups = [];
    for (const p of ps) {
      const g = groups.at(-1);
      if (g && p.d - g.at(-1).d <= perim + 2 * tol) g.push(p); else groups.push([p]);
    }
    const ringSet = new Set(ids);
    for (const g of groups) {
      const dLo = g[0].d - SAME_PASSAGE_M, dHi = g.at(-1).d + SAME_PASSAGE_M;
      const hasOther = ids.some((id) => (adj.get(id) ?? []).some((arm) => !ringSet.has(arm.neighbor)
        && arm.cls === 'countable' && distToRoute(armPoint(id, arm.neighbor), dLo, dHi) > tol));
      if (!hasOther) continue;
      const c = { lat: 0, lon: 0 };
      for (const id of ids) { c.lat += nodes.get(id).lat / ids.length; c.lon += nodes.get(id).lon / ids.length; }
      checkpoints.push({ lat: c.lat, lon: c.lon, routeDistanceM: g[0].d, source: 'roundabout', osmNodeId: null, osmWayId: w.id });
      for (const p of g) suppress.push({ ...nodes.get(p.id), d: p.d });
    }
  }

  // Stap 5/5b: geometrische kruisingen
  const edgeGrid = makeGrid();
  for (const w of ways.values()) {
    for (let i = 1; i < w.nodeIds.length; i++) {
      const a = w.nodeIds[i - 1], b = w.nodeIds[i];
      if (a === b || !nodes.has(a) || !nodes.has(b)) continue;
      const A = nodeXY(a), B = nodeXY(b);
      edgeGrid.add({ w, a, b }, A.x, A.y, B.x, B.y);
    }
  }
  for (let i = 0; i < R.length - 1; i++) {
    const segB = bearingDeg(routePoints[i], routePoints[i + 1]);
    if (cum[i + 1] - cum[i] === 0) continue;
    for (const e of edgeGrid.query(R[i].x, R[i].y, R[i + 1].x, R[i + 1].y)) {
      if (e.w.cls !== 'countable' || isGradeSeparated(e.w.tags)) continue;
      const na = nodes.get(e.a), nb = nodes.get(e.b);
      if (axisDiff(segB, bearingDeg(na, nb)) <= CROSS_MIN_DEG) continue;
      const x = segmentIntersection(routePoints[i], routePoints[i + 1], na, nb);
      if (!x) continue;
      // snijpunt op het eind van een routesegment telt bij het volgende segment (geen dubbele telling)
      if (x.ta > 1 - 1e-9 && i < R.length - 2) continue;
      // alleen raken van een doodlopend wegeinde is geen kruising
      const tip = x.tb < 1e-9 ? e.a : x.tb > 1 - 1e-9 ? e.b : null;
      if (tip !== null && (adj.get(tip)?.length ?? 0) <= 1) continue;
      const d = cum[i] + x.ta * (cum[i + 1] - cum[i]);
      if (suppress.some((s) => Math.abs(s.d - d) < SAME_PASSAGE_M && haversineM(s, x) <= tol)) continue;
      // de way die de route hier volgt
      const P = pr.toXY(x);
      let follow = null, best = Infinity;
      for (const f of edgeGrid.query(P.x, P.y, P.x, P.y, tol)) {
        const r = ptSeg(P, nodeXY(f.a), nodeXY(f.b));
        if (r.dist > tol || r.dist >= best) continue;
        if (axisDiff(segB, bearingDeg(nodes.get(f.a), nodes.get(f.b))) >= FOLLOW_MAX_DEG) continue;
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
      if (prev.source === 'crossing' && c.source !== 'crossing') out[out.length - 1] = { ...c, routeDistanceM: Math.min(c.routeDistanceM, prev.routeDistanceM) };
      continue;
    }
    out.push(c);
  }
  return out.map((c, seq) => ({ seq, lat: c.lat, lon: c.lon, routeDistanceM: c.routeDistanceM, source: c.source, osmNodeId: c.osmNodeId, osmWayId: c.osmWayId }));
}
