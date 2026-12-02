// Genereert test/fixtures/junctions/*.json (Overpass-JSON + route) in een lokaal metrisch stelsel.
// Gebruik: node scripts/make-junction-fixtures.js
import { writeFileSync } from 'node:fs';
import { makeProjector } from '../server/geo/geo.js';

const pr = makeProjector({ lat: 52.27, lon: 4.97 });
const outDir = new URL('../test/fixtures/junctions/', import.meta.url);
let ROT = 0; // rotatie in graden (tegen de klok in) voor de geroteerde varianten
const ll = (x, y) => {
  const r = (ROT * Math.PI) / 180;
  const p = pr.toLatLon({ x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) });
  return { lat: +p.lat.toFixed(9), lon: +p.lon.toFixed(9) };
};
const way = (id, tags, pts) => ({ type: 'way', id, tags, nodes: pts.map((p) => p[0]), geometry: pts.map(([, x, y]) => ll(x, y)) });
const route = (pts) => pts.map(([x, y]) => ll(x, y));
const fw = { highway: 'footway' }, res = { highway: 'residential' };
const fx = {};

const T = (side, ry = 0, sideEnd = [0, -100]) => ({
  overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]), way(11, side, [[2, 0, 0], [4, ...sideEnd]])] },
  route: route([[-100, ry], [-50, ry], [0, ry], [50, ry], [100, ry]]),
});
const ring = (splitAt = null, extra = []) => {
  // ring r=15 rond (0,0); extra: extra knopen [id, graden] op de ring
  const pts = [[101, 270], ...extra.filter((e) => e[1] > 270), [102, 360], [103, 90], [104, 180]]
    .map(([id, a]) => [id, 15 * Math.cos((a * Math.PI) / 180), 15 * Math.sin((a * Math.PI) / 180)]);
  const tags = { highway: 'unclassified', junction: 'roundabout' };
  const closedRing = [...pts, pts[0]];
  const ways = splitAt === null ? [way(20, tags, closedRing)]
    : [way(20, tags, closedRing.slice(0, splitAt + 1)), way(25, tags, closedRing.slice(splitAt))];
  return [...ways, way(21, res, [[201, 0, -100], pts[0]]), way(22, res, [pts.find((p) => p[0] === 102), [202, 100, 0]]),
    way(23, res, [pts.find((p) => p[0] === 103), [203, 0, 100]]), way(24, res, [pts.find((p) => p[0] === 104), [204, -100, 0]])];
};
const rotonde = () => ({ overpass: { elements: ring() }, route: route([[0, -100], [0, -15], [15, 0], [0, 15], [0, 100]]), centroid: ll(0, 0) });

fx.rechtdoor_T = T(fw);
fx.oprit = T({ highway: 'service', service: 'driveway' });
fx.prive_pad = T({ highway: 'footway', access: 'private' });
fx.gps_afwijking = T(fw, 6);
fx.doodlopend = T(res, 0, [0, -30]);
fx.parallel_pad = { overpass: { elements: [way(10, fw, [[1, -100, 10], [2, 0, 10], [3, 100, 10]]), way(11, fw, [[2, 0, 10], [4, 0, 60]])] },
  route: route([[-100, 0], [-50, 0], [0, 0], [50, 0], [100, 0]]) };
fx.dubbele_passage = { overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]), way(11, fw, [[2, 0, 0], [4, 0, -100]])] },
  route: route([[-100, 0], [100, 0], [100, 50], [-100, 50], [-100, 0], [0, 0], [0, -100]]) };
fx.veld_kruising = { overpass: { elements: [way(10, fw, [[1, 0, -100], [2, 0, 100]])] }, route: route([[-100, 5], [100, -5]]) };
fx.samenvoegen = { overpass: { elements: [way(10, fw, [[1, 0, -100], [2, 0, 100]]), way(11, fw, [[3, 3, -100], [4, 3, 100]])] }, route: route([[-100, 0], [100, 0]]) };
fx.rotonde = rotonde();
const brug = { elements: [way(10, fw, [[1, 0, -100], [2, 0, 100]]), way(11, { highway: 'footway', bridge: 'yes', layer: '1' }, [[3, -50, 0], [4, 50, 0]])] };
fx.brug_over = { overpass: brug, route: route([[-100, 0], [-50, 0], [50, 0], [100, 0]]) };
fx.brug_onder = { overpass: brug, route: route([[0, -100], [0, -50], [0, 50], [0, 100]]) };

// --- Fix-ronde 1: op knopen gesnapte routes (zoals Task 17 met Dijkstra bouwt) ---
const c60 = [100 * Math.cos(Math.PI / 3), 100 * Math.sin(Math.PI / 3)];
fx.snap_bocht60 = { overpass: { elements: [way(10, fw, [[1, -100, 0], [2, 0, 0], [3, ...c60]])] }, route: route([[-100, 0], [0, 0], c60]) };
fx.snap_heen_terug = { overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]), way(11, fw, [[2, 0, 0], [4, 0, -100]])] },
  route: route([[-100, 0], [0, 0], [0, -100], [0, 0], [100, 0]]) };
{
  const extra = [[105, 300], [106, 330]];
  const els = ring(3, extra); // ring in twee ways, ongelijke knoopafstand
  const P = (a) => [15 * Math.cos((a * Math.PI) / 180), 15 * Math.sin((a * Math.PI) / 180)];
  fx.snap_rotonde_gesplitst = { overpass: { elements: els }, route: route([[0, -100], P(270), P(300), P(330), P(0), P(90), [0, 100]]), centroid: ll(0, 0) };
}
for (const off of [6, 7, 8]) {
  fx[`snap_stoep_${off}`] = { overpass: { elements: [
    way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]),
    way(11, fw, [[11, -100, off], [12, 0, off], [13, 100, off]]), way(12, fw, [[12, 0, off], [14, 0, off + 50]])] },
  route: route([[-100, 0], [0, 0], [100, 0]]) };
}
{
  const end = [5 + 70 * Math.SQRT1_2, -70 * Math.SQRT1_2];
  fx.snap_bocht_na_kruising = { overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, 5, 0], [4, ...end]]), way(11, fw, [[2, 0, 0], [5, 0, 100]])] },
    route: route([[-100, 0], [0, 0], [5, 0], end]) };
}
// --- Fix-ronde 2: oprit/privé-vork onder kleine hoek, veldkruising vlak bij een T-knoop ---
const polar = (deg, r = 100) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
for (const [name, tags, deg] of [['snap_oprit_vork20', { highway: 'service', service: 'driveway' }, -20], ['snap_prive_vork28', { highway: 'footway', access: 'private' }, -28]]) {
  fx[name] = { overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]), way(11, tags, [[2, 0, 0], [4, ...polar(deg)]])] },
    route: route([[-100, 0], [0, 0], [100, 0]]) };
}
fx.snap_bocht60_oprit27 = { overpass: { elements: [way(10, res, [[1, -100, 0], [2, 0, 0], [3, ...polar(-60)]]),
  way(11, { highway: 'service', service: 'driveway' }, [[2, 0, 0], [4, ...polar(-33)]])] }, route: route([[-100, 0], [0, 0], polar(-60)]) };
fx.veld_bij_T = { overpass: { elements: [way(10, fw, [[1, 0, -100], [2, 0, 8], [3, 0, 100]]), way(11, fw, [[2, 0, 8], [4, 100, 8]])] },
  route: route([[-100, 0], [100, 0]]) };
// R12: alleen een oversteek (footway=crossing) sluit aan op de weg → geen checkpoint
fx.alleen_oversteek = T({ highway: 'footway', footway: 'crossing' });
// R12: oversteek met stoepen aan beide kanten: alleen de wegknoop (2) telt
{
  const sw = { highway: 'footway', footway: 'sidewalk' }, cr = { highway: 'footway', footway: 'crossing' };
  fx.oversteek_met_stoepen = { overpass: { elements: [
    way(10, res, [[1, -100, 0], [2, 0, 0], [3, 100, 0]]),
    way(30, sw, [[31, -100, -6], [5, 0, -6], [32, 100, -6]]), way(40, sw, [[41, -100, 6], [6, 0, 6], [42, 100, 6]]),
    way(50, cr, [[5, 0, -6], [2, 0, 0], [6, 0, 6]]),
    way(60, fw, [[7, 0, -100], [5, 0, -6]]), way(70, fw, [[6, 0, 6], [8, 0, 100]]),
  ] }, route: route([[0, -100], [0, -6], [0, 0], [0, 6], [0, 100]]) };
}
ROT = 37;
fx.rot37_rechtdoor_T = T(fw);
fx.rot37_rotonde = rotonde();
ROT = 0;

for (const [k, v] of Object.entries(fx)) writeFileSync(new URL(`${k}.json`, outDir), JSON.stringify(v, null, 1) + '\n');
console.log(`${Object.keys(fx).length} fixtures geschreven`);
