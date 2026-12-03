// Analyseer de route + kruispunten van hike 1: per kruispunt afslag, zijarmen, koersen.
// Gebruik: node scripts/analyze-kruispunten.js <kopie van data/hike-tracker.db> test/fixtures/demo-overpass.json routes/speeltuin-hike/kruispunten.json
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'file:///C:/Users/lucad/Documents/Projects/Hike%20Tracker/server/geo/';
const { buildGraph } = await import(P + 'osm.js');
const { makeProjector, polylineLengths, haversineM, bearingDeg } = await import(P + 'geo.js');

const [dbPath, overpassPath, outPath, hikeArg = '1'] = process.argv.slice(2);
const hikeId = Number(hikeArg);
const db = new DatabaseSync(dbPath);
const hike = db.prepare('select * from hikes where id=?').get(hikeId);
const route = JSON.parse(hike.route_json);
const cps = db.prepare('select * from checkpoints where hike_id=? order by seq').all(hikeId);
const osm = JSON.parse(readFileSync(overpassPath, 'utf8'));
const { nodes, adj, ways } = buildGraph(osm);
const pr = makeProjector(route[0]);
const R = route.map(pr.toXY);
const cum = polylineLengths(route);
const total = cum.at(-1);
const bear = (a, b) => ((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI + 360) % 360;
const norm = (d) => { d = ((d + 540) % 360) - 180; return d === -180 ? 180 : d; };
const pointAt = (d) => {
  d = Math.max(0, Math.min(total, d));
  let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++;
  const len = cum[i + 1] - cum[i], f = len > 0 ? (d - cum[i]) / len : 0;
  return { x: R[i].x + f * (R[i + 1].x - R[i].x), y: R[i].y + f * (R[i + 1].y - R[i].y) };
};
const nxy = (id) => pr.toXY(nodes.get(id));
const walkArm = (id, nb, L = 15) => {
  let prev = id, cur = nb, acc = 0, last = nxy(nb);
  for (let g = 0; g < 500; g++) {
    const A = nxy(prev), B = nxy(cur), l = Math.hypot(B.x - A.x, B.y - A.y);
    if (acc + l >= L && l > 0) { const f = (L - acc) / l; return { x: A.x + f * (B.x - A.x), y: A.y + f * (B.y - A.y) }; }
    acc += l; last = B;
    const nx = adj.get(cur); if (!nx || nx.length !== 2) return last;
    const n = nx.find((a) => a.neighbor !== prev); if (!n) return last;
    prev = cur; cur = n.neighbor;
  }
  return last;
};
const countable = (a) => a.cls === 'countable';

const out = [];
for (const c of cps) {
  const P0 = pr.toXY(c), d = c.route_distance_m;
  const inB = bear(pointAt(d - 15), pointAt(d));          // looprichting bij aankomst
  const outB = bear(pointAt(d), pointAt(d + 15));         // looprichting bij vertrek
  // knoop zoeken
  let nodeId = c.osm_node_id && adj.has(c.osm_node_id) ? c.osm_node_id : null;
  if (!nodeId) {
    let best = 20;
    for (const [id, arms] of adj) {
      if (arms.filter(countable).length < 3) continue;
      const q = nxy(id), dd = Math.hypot(q.x - P0.x, q.y - P0.y);
      if (dd < best) { best = dd; nodeId = id; }
    }
  }
  let arms = [];
  const allArms = (id, filt) => { const N = nxy(id); return adj.get(id).filter(filt).map((a) => {
      const b = bear(N, walkArm(id, a.neighbor)); const w = ways.get(a.wayId);
      return { bearing: Math.round(b), name: w?.tags?.name ?? null, hw: w?.tags?.highway, cls: a.cls };
    }); };
  if (nodeId) arms = allArms(nodeId, countable);
  else { // geen telbare knoop: neem dichtstbijzijnde knoop met >=3 armen van welke soort ook
    let best = 25, alt = null;
    for (const [id, a] of adj) { if (a.length < 3) continue; const q = nxy(id), dd = Math.hypot(q.x - P0.x, q.y - P0.y); if (dd < best) { best = dd; alt = id; } }
    if (alt) { nodeId = alt; arms = allArms(alt, () => true); }
  }
  const N0 = nodeId ? nxy(nodeId) : P0;
  const backB = bear(N0, pointAt(d - 12)), fwdB = bear(N0, pointAt(d + 12));
  let inIdx = -1, outIdx = -1, bi = 1e9, bo = 1e9;
  arms.forEach((a, k) => { const x = Math.abs(norm(a.bearing - backB)); if (x < bi) { bi = x; inIdx = k; } });
  arms.forEach((a, k) => { if (k === inIdx) return; const x = Math.abs(norm(a.bearing - fwdB)); if (x < bo) { bo = x; outIdx = k; } });
  const ref = inIdx >= 0 ? (arms[inIdx].bearing + 180) % 360 : inB;
  arms.forEach((a) => { a.rel = norm(a.bearing - ref); });
  const turn = outIdx >= 0 ? arms[outIdx].rel : norm(outB - inB);
  const outRel = turn;
  const side = arms.filter((_, k) => k !== inIdx && k !== outIdx);
  const ring = c.source === 'roundabout';
  out.push({
    id: c.id, seq: c.seq, lat: c.lat, lon: c.lon, d: Math.round(d), source: c.source,
    inB: Math.round(ref), outB: Math.round(outIdx >= 0 ? arms[outIdx].bearing : outB), backB: Math.round(backB), fwdB: Math.round(fwdB), turn: Math.round(turn), outRel: Math.round(outRel),
    sideLeft: side.filter((a) => a.rel < outRel).map((a) => Math.round(a.rel)),
    sideRight: side.filter((a) => a.rel > outRel).map((a) => Math.round(a.rel)),
    nArms: arms.length, matchErr: Math.round(bo), inErr: Math.round(bi), ring,
    outName: outIdx >= 0 ? arms[outIdx].name : null, inName: inIdx >= 0 ? arms[inIdx].name : null,
    arms, inIdx, outIdx, names: [...new Set(arms.map((a) => a.name).filter(Boolean))],
  });
}
// afstanden + hemelsbrede koers tussen opeenvolgende kruispunten
const start = route[0], finish = route.at(-1);
const pts = [{ lat: start.lat, lon: start.lon, d: 0 }, ...out, { lat: finish.lat, lon: finish.lon, d: total }];
for (let i = 1; i < pts.length; i++) {
  const a = pts[i - 1], b = pts[i];
  const leg = { walk: Math.round(b.d - a.d), air: Math.round(haversineM(a, b)), course: Math.round(bearingDeg(a, b)) };
  if (i < pts.length - 1) out[i - 1].legFromPrev = leg; else var lastLeg = leg;
}
writeFileSync(outPath, JSON.stringify({ name: hike.name, total: Math.round(total), route, start, finish, lastLeg, cps: out }, null, 1));
if(process.env.ALL)for(const o of out)console.log(o.seq,o.d,o.source,'turn',o.turn,'L',o.sideLeft.join(','),'R',o.sideRight.join(','),'n',o.nArms,'err',o.inErr,o.matchErr,o.outName??'');const F=new Set((process.env.SHOW||"").split(",").map(Number));for (const o of out) if(F.has(o.seq)) console.log(JSON.stringify(o));
