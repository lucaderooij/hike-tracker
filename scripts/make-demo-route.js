// Demoroute Abcoude (Task 17): Overpass-data ophalen (eenmalig, gecachet), met Dijkstra een rondwandeling
// langs vaste tussenpunten bouwen, en de scenario's S1–S9 vastleggen.
// Gebruik: node scripts/make-demo-route.js [--refresh]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOverpassQuery, fetchOverpass, buildGraph, isRoadside } from '../server/geo/osm.js';
import { findJunctions } from '../server/geo/junctions.js';
import { haversineM, makeProjector, segmentIntersection } from '../server/geo/geo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'test', 'fixtures');
const OVERPASS_FILE = path.join(FIX, 'demo-overpass.json');
const GPX_FILE = path.join(FIX, 'demo-route.gpx');
const SCEN_FILE = path.join(FIX, 'demo-scenarios.json');
const BBOX = { south: 52.260, west: 4.945, north: 52.290, east: 5.000 };
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const SETTINGS = { matchToleranceM: 12, mergeM: 5 };
// bebouwde kom Abcoude (ruwe rechthoek) voor S1
export const VILLAGE = { south: 52.2625, west: 4.9620, north: 52.2770, east: 4.9830 };

// Vaste tussenpunten (lat, lon); elk wordt op de dichtstbijzijnde knoop van een telbare way gelegd.
// `node` (optioneel) legt het tussenpunt exact op die OSM-knoop (voorkomt heen-en-terug-artefacten).
const WAYPOINTS = [
  { name: 'Start Kerkplein', lat: 52.27250, lon: 4.97460 },
  { name: 'Angsteloord', lat: 52.26930, lon: 4.97660 },
  { name: 'Oversteek Molenweg (S8), voetpad noord', lat: 52.27005, lon: 4.97406, node: 13304859233 },
  { name: 'Oversteek Molenweg (S8), voetpad zuid', lat: 52.27005, lon: 4.97406, node: 13304859234 },
  { name: 'Voetgangersgebied zuid van de Molenweg', lat: 52.26990, lon: 4.97400, node: 13296409432 },
  { name: 'De Hilt (opritten, S2)', lat: 52.26490, lon: 4.96960 },
  { name: 'Rotonde Burg. des Tombeweg, ingang zuid (S3)', lat: 52.26729, lon: 4.96732, node: 45952048 },
  { name: 'Rotonde Burg. des Tombeweg, uitgang west (S3)', lat: 52.26742, lon: 4.96713, node: 45953415 },
  { name: 'Fietsbrug over de A2 (S4)', lat: 52.26385, lon: 4.95980, node: 599559498 },
  { name: 'Polderweg noord (S6)', lat: 52.27780, lon: 4.95360 },
  { name: 'Voetangelweg', lat: 52.27780, lon: 4.96110 },
  { name: 'Delphine doodlopend (S5)', lat: 52.27456, lon: 4.96839, node: 45980404 },
  { name: 'Rotonde Broekzijdselaan (S3)', lat: 52.27455, lon: 4.97189, node: 1584458410 },
  { name: 'Finish Kerkplein', lat: 52.27250, lon: 4.97460 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadOverpass(refresh) {
  if (!refresh && fs.existsSync(OVERPASS_FILE)) return JSON.parse(fs.readFileSync(OVERPASS_FILE, 'utf8'));
  const q = buildOverpassQuery(BBOX);
  let lastErr;
  for (const url of ENDPOINTS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const json = await fetchOverpass(url, q);
        fs.writeFileSync(OVERPASS_FILE, JSON.stringify(json));
        console.log(`Overpass: ${json.elements.length} elementen van ${url}`);
        return json;
      } catch (err) { lastErr = err; console.warn(`Overpass ${url} poging ${attempt + 1} mislukt`); await sleep(2000 * 2 ** attempt); }
    }
  }
  throw lastErr;
}

function dijkstra(g, from, to, used = new Set()) {
  const dist = new Map([[from, 0]]), prev = new Map(), done = new Set();
  const heap = [[0, from]];
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, u] = pop();
    if (done.has(u)) continue;
    done.add(u);
    if (u === to) break;
    for (const arm of g.adj.get(u) ?? []) {
      const w = g.ways.get(arm.wayId);
      const t = w.tags;
      let f = arm.cls === 'countable' || isRoadside(t) ? 1 : 20; // stoep/oversteek mag de route zelf zijn (R12)
      if (['motorway', 'motorway_link', 'trunk', 'primary', 'secondary'].includes(t.highway)) f = 50;
      if (t.foot === 'no' || t.foot === 'use_sidepath') f = 50;
      if (used.has(`${u}>${arm.neighbor}`) || used.has(`${arm.neighbor}>${u}`)) f *= 8; // geen dubbele stukken
      const nd = d + f * haversineM(g.nodes.get(u), g.nodes.get(arm.neighbor));
      if (nd < (dist.get(arm.neighbor) ?? Infinity)) { dist.set(arm.neighbor, nd); prev.set(arm.neighbor, [u, arm.wayId]); push([nd, arm.neighbor]); }
    }
  }
  if (!prev.has(to) && from !== to) throw new Error(`geen pad ${from} → ${to}`);
  const nodes = [to], wayIds = [];
  for (let c = to; c !== from;) { const [p, w] = prev.get(c); nodes.unshift(p); wayIds.unshift(w); c = p; }
  return { nodes, wayIds };
}

function nearestNode(g, p) {
  let best = null, bd = Infinity;
  for (const [id, arms] of g.adj) {
    if (!arms.some((a) => a.cls === 'countable')) continue;
    const d = haversineM(p, g.nodes.get(id));
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

export function buildRoute(g) {
  const snapped = WAYPOINTS.map((w) => w.node ?? nearestNode(g, w));
  const nodes = [snapped[0]], wayIds = [];
  for (let i = 1; i < snapped.length; i++) {
    const used = new Set();
    for (let k = 1; k < nodes.length; k++) used.add(`${nodes[k - 1]}>${nodes[k]}`);
    const r = dijkstra(g, snapped[i - 1], snapped[i], used);
    nodes.push(...r.nodes.slice(1)); wayIds.push(...r.wayIds);
  }
  // knopen < 0,5 m na de vorige vallen weg (zoals parseGpx doet), zodat GPX en knoopvolgorde 1-op-1 zijn
  const keepN = [nodes[0]], keepW = [];
  for (let i = 1; i < nodes.length; i++) {
    if (haversineM(g.nodes.get(keepN.at(-1)), g.nodes.get(nodes[i])) < 0.5) continue;
    keepN.push(nodes[i]); keepW.push(wayIds[i - 1]);
  }
  return { nodes: keepN, wayIds: keepW, snapped };
}

const inBox = (p, b) => p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;
const isGS = (t = {}) => (t.bridge && t.bridge !== 'no') || (t.tunnel && t.tunnel !== 'no');
const ROAD = new Set(['primary', 'secondary', 'tertiary', 'unclassified']);
const FOOTISH = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'track', 'steps']);

/** Analyseert route + checkpoints en levert per scenario de betrokken ids. */
export function analyse(g, route, cps) {
  const { nodes, wayIds } = route;
  const pts = nodes.map((id) => g.nodes.get(id));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineM(pts[i - 1], pts[i]));
  const total = cum.at(-1);
  const cpNodes = new Set(cps.filter((c) => c.osmNodeId).map((c) => c.osmNodeId));
  const S = {};

  const village = cps.filter((c) => c.source === 'osm-node' && inBox(c, VILLAGE));
  S.S1 = { description: 'Dorpskern Abcoude: dicht stratenpatroon', bbox: VILLAGE, osmNodeIds: village.map((c) => c.osmNodeId), expected: '>= 6 osm-node-checkpoints binnen de bebouwde kom, elk op een OSM-knoop' };

  // S2: routeknopen met ≥1 zijarm waarvan alle zijarmen uncountable (oprit/parkeer/privé) zijn
  const s2 = [];
  for (let i = 1; i < nodes.length - 1; i++) {
    const arms = g.adj.get(nodes[i]) ?? [];
    const side = arms.filter((a) => a.neighbor !== nodes[i - 1] && a.neighbor !== nodes[i + 1]);
    if (side.length && side.every((a) => a.cls === 'uncountable')) {
      s2.push({ osmNodeId: nodes[i], wayIds: [...new Set(side.map((a) => a.wayId))], service: [...new Set(side.map((a) => g.ways.get(a.wayId).tags.service ?? g.ways.get(a.wayId).tags.access))] });
    }
  }
  S.S2 = { description: 'Route passeert knopen waarvan de enige zijarm een oprit/parkeerpad/privé-way is', nodes: s2, expected: 'geen checkpoint op deze knopen' };

  // S3: rotondes die de route raakt
  const ringWays = [...g.ways.values()].filter((w) => w.tags.junction === 'roundabout');
  const routeSet = new Set(nodes);
  const rings = [];
  for (const w of ringWays) if (w.nodeIds.some((n) => routeSet.has(n))) rings.push(w.id);
  const rbCps = cps.filter((c) => c.source === 'roundabout');
  S.S3 = { description: 'Rotondes op de route', ringWayIds: rings, roundaboutCheckpoints: rbCps.map((c) => ({ osmWayId: c.osmWayId, routeDistanceM: Math.round(c.routeDistanceM) })), expected: 'precies 1 roundabout-checkpoint per passage' };

  // S4: route over brug/door tunnel die een andere way kruist zonder gedeelde knoop
  const s4 = [];
  for (let i = 1; i < nodes.length; i++) {
    const w = g.ways.get(wayIds[i - 1]);
    if (!isGS(w.tags)) continue;
    const a = pts[i - 1], b = pts[i];
    for (const o of g.ways.values()) {
      if (o.id === w.id || isGS(o.tags) || o.cls === 'excluded') continue;
      for (let k = 1; k < o.nodeIds.length; k++) {
        const c = g.nodes.get(o.nodeIds[k - 1]), d = g.nodes.get(o.nodeIds[k]);
        if (!c || !d) continue;
        const x = segmentIntersection(a, b, c, d);
        if (x && x.ta > 0.01 && x.ta < 0.99) s4.push({ bridgeWayId: w.id, crossedWayId: o.id, crossedHighway: o.tags.highway, lat: x.lat, lon: x.lon, routeDistanceM: Math.round(cum[i - 1] + x.ta * (cum[i] - cum[i - 1])) });
      }
    }
  }
  S.S4 = { description: 'Ongelijkvloerse kruising (brug/tunnel) op de route', crossings: s4, expected: 'geen checkpoint binnen 12 m van het kruisingspunt' };

  // S5: omkeerpunten (heen-en-terug) — knoop X waar de route terugkeert langs dezelfde weg
  const s5 = [];
  for (let i = 1; i < nodes.length - 1; i++) {
    if (nodes[i - 1] !== nodes[i + 1]) continue;
    // loop terug tot de knoop waar heen- en terugweg uit elkaar gaan
    let k = 1;
    while (i - k - 1 >= 0 && i + k + 1 < nodes.length && nodes[i - k - 1] === nodes[i + k + 1]) k++;
    const j = nodes[i - k];
    s5.push({ deadEndNodeId: nodes[i], junctionNodeId: j, stubWayIds: [...new Set(wayIds.slice(i - k, i))], stubLengthM: Math.round(cum[i] - cum[i - k]) });
  }
  S.S5 = { description: 'Heen-en-terug-stuk: doodlopend stuk in en via dezelfde weg terug', stubs: s5, expected: 'kruispunt aan het begin levert 2 checkpoints met hetzelfde osmNodeId' };

  // S6: langste routevenster met ≤1 checkpoint
  const ds = [0, ...cps.map((c) => c.routeDistanceM), total];
  let best = { fromM: 0, toM: 0, lengthM: 0 };
  for (let i = 0; i + 2 < ds.length; i++) {
    const len = ds[i + 2] - ds[i];
    if (len > best.lengthM) best = { fromM: Math.round(ds[i]), toM: Math.round(ds[i + 2]), lengthM: Math.round(len) };
  }
  const s6Ways = [...new Set(wayIds.filter((_, i) => cum[i] >= best.fromM && cum[i + 1] <= best.toM))];
  S.S6 = { description: 'Buitengebied: lang stuk zonder zijwegen', ...best, wayIds: s6Ways, names: [...new Set(s6Ways.map((id) => g.ways.get(id).tags.name).filter(Boolean))], expected: '>= 800 m route met hoogstens 1 checkpoint' };

  // S7: gevolgde wegtypes + checkpoints op beide
  const types = {};
  wayIds.forEach((id) => { const h = g.ways.get(id).tags.highway; types[h] = (types[h] ?? 0) + 1; });
  const onType = (pred) => cps.filter((c) => c.osmNodeId && nodes.includes(c.osmNodeId)).filter((c) => {
    const i = nodes.indexOf(c.osmNodeId);
    return [wayIds[i - 1], wayIds[i]].filter(Boolean).some((id) => pred(g.ways.get(id).tags.highway));
  }).map((c) => c.osmNodeId);
  S.S7 = { description: 'Mix van wegtypes', followedHighwayTypes: types, checkpointsOnFootish: onType((h) => FOOTISH.has(h)), checkpointsOnResidential: onType((h) => h === 'residential'), expected: 'footway/cycleway/path én residential gevolgd; kruispunten op beide gevonden' };

  // S8: route steekt een doorgaande weg gelijkvloers over: knoop op een ROAD-way die de route niet volgt
  const s8 = [];
  for (let i = 1; i < nodes.length - 1; i++) {
    const inW = g.ways.get(wayIds[i - 1]), outW = g.ways.get(wayIds[i]);
    if (ROAD.has(inW.tags.highway) || ROAD.has(outW.tags.highway)) continue;
    const roads = (g.adj.get(nodes[i]) ?? []).filter((a) => a.cls === 'countable' && ROAD.has(g.ways.get(a.wayId).tags.highway) && !isGS(g.ways.get(a.wayId).tags));
    if (roads.length >= 2) s8.push({ osmNodeId: nodes[i], roadWayIds: [...new Set(roads.map((a) => a.wayId))], roadNames: [...new Set(roads.map((a) => g.ways.get(a.wayId).tags.name).filter(Boolean))], checkpoint: cpNodes.has(nodes[i]) });
  }
  S.S8 = { description: 'Gelijkvloerse oversteek van een doorgaande weg', crossings: s8, expected: '1 checkpoint op de kruising' };

  S.S9 = { description: 'Rondroute: start = finish', startFinishM: Math.round(haversineM(pts[0], pts.at(-1)) * 100) / 100, expected: 'eerste en laatste routepunt < 15 m van elkaar' };
  return { totalM: total, scenarios: S };
}

export function toGpx(pts) {
  const trk = pts.map((p) => `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"></trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="HikeTracker make-demo-route" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Demoroute Abcoude</name></metadata>
  <trk>
    <name>Demoroute Abcoude</name>
    <trkseg>
${trk}
    </trkseg>
  </trk>
</gpx>
`;
}

async function main() {
  const json = await loadOverpass(process.argv.includes('--refresh'));
  const g = buildGraph(json);
  const route = buildRoute(g);
  const pts = route.nodes.map((id) => g.nodes.get(id));
  const cps = findJunctions(pts, json, SETTINGS);
  const { totalM, scenarios } = analyse(g, route, cps);
  fs.writeFileSync(GPX_FILE, toGpx(pts));
  fs.writeFileSync(SCEN_FILE, JSON.stringify({ settings: SETTINGS, routeNodeIds: route.nodes, waypoints: WAYPOINTS.map((w, i) => ({ ...w, osmNodeId: route.snapped[i] })), routeLengthM: Math.round(totalM), routePoints: pts.length, checkpointCount: cps.length, scenarios }, null, 2) + '\n');

  const S = scenarios;
  const ok = {
    S1: S.S1.osmNodeIds.length >= 6,
    S2: S.S2.nodes.length > 0,
    S3: S.S3.ringWayIds.length > 0,
    S4: S.S4.crossings.length > 0,
    S5: S.S5.stubs.length > 0,
    S6: S.S6.lengthM >= 800,
    S7: S.S7.checkpointsOnFootish.length > 0 && S.S7.checkpointsOnResidential.length > 0,
    S8: S.S8.crossings.length > 0,
    S9: S.S9.startFinishM < 15,
  };
  console.log(`Route: ${(totalM / 1000).toFixed(2)} km, ${pts.length} punten, ${cps.length} checkpoints`);
  console.log(`  bronnen: ${JSON.stringify(cps.reduce((m, c) => ({ ...m, [c.source]: (m[c.source] ?? 0) + 1 }), {}))}`);
  console.log(`S1 dorpskern: ${S.S1.osmNodeIds.length} osm-node-checkpoints`);
  console.log(`S2 opritten/privé: ${S.S2.nodes.length} knopen, waarvan met checkpoint: ${S.S2.nodes.filter((n) => cps.some((c) => c.osmNodeId === n.osmNodeId)).length}`);
  console.log(`S3 rotondes: ringen ${S.S3.ringWayIds.join(',')}; roundabout-checkpoints ${S.S3.roundaboutCheckpoints.length}`);
  console.log(`S4 brug/tunnel-kruisingen: ${S.S4.crossings.length} (${S.S4.crossings.map((c) => `${c.bridgeWayId}×${c.crossedWayId}`).join(', ')})`);
  console.log(`S5 heen-en-terug: ${S.S5.stubs.map((s) => `knoop ${s.junctionNodeId} (${s.stubLengthM} m)`).join(', ')}`);
  console.log(`S6 buitengebied: ${S.S6.lengthM} m (${S.S6.fromM}–${S.S6.toM}) ${S.S6.names.join(', ')}`);
  console.log(`S7 wegtypes: ${JSON.stringify(S.S7.followedHighwayTypes)}; cp op voet/fiets ${S.S7.checkpointsOnFootish.length}, op residential ${S.S7.checkpointsOnResidential.length}`);
  console.log(`S8 oversteek doorgaande weg: ${S.S8.crossings.map((c) => `${c.osmNodeId} ${c.roadNames.join('/')} cp=${c.checkpoint}`).join(', ')}`);
  console.log(`S9 start-finish: ${S.S9.startFinishM} m`);
  for (const [k, v] of Object.entries(ok)) console.log(`${k}: ${v ? 'aanwezig' : 'ONTBREEKT'}`);
  if (!Object.values(ok).every(Boolean)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
