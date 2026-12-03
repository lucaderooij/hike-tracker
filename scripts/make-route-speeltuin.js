// Rondroute Abcoude ~4 km vanaf het speeltuintje naast Snackbar Van Schaick (Raadhuisplein),
// over echte OSM-paden door de westelijke woonwijken, met ruime afstand tot Albert Heijn en PLUS Koot
// en niet verder over de Molenweg dan de ingang van het fort.
// Gebruik: node scripts/make-route-speeltuin.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGraph, isRoadside } from '../server/geo/osm.js';
import { haversineM } from '../server/geo/geo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OVERPASS_FILE = path.join(ROOT, 'test', 'fixtures', 'demo-overpass.json');
const OUT = path.join(ROOT, 'routes', 'abcoude-speeltuin-4km.gpx');

// OSM: speeltuin = zandbak (way 1109660072) + basketbalveldje (way 1109659518), snackbar node 2874091467.
// De enige toegang is het voetpad langs de oostkant (way 441950528), bij de noordoosthoek van het veldje.
// Start en finish in het midden van de zandbak; bij de ingang splitst de route:
// heen naar het noorden (Voordijk), terug vanuit het zuiden (Raadhuislaan → voetpad).
export const START = { name: 'Midden speeltuintje Raadhuisplein (naast Snackbar Van Schaick)', lat: 52.269979, lon: 4.972751 };
export const ENTRANCE = { name: 'Ingang speeltuin (voetpad oostkant)', lat: 52.2699579, lon: 4.9731262, osmNodeId: 4396370470 };
const OUT_VIA = [{ name: 'Voetpad noord → Voordijk', osmNodeId: 4396370612 }, { name: 'Voordijk west, langs de zandbak', osmNodeId: 1605579578 }];
const IN_VIA = { name: 'Raadhuislaan → voetpad zuid', osmNodeId: 4396370473 };
// Te vermijden: geen routepunt binnen AVOID_M van deze winkels
export const AVOID = [
  { name: 'Albert Heijn, Dokter van Doornplein 2', lat: 52.27288, lon: 4.97340 },
  { name: 'PLUS Koot, Amsterdamsestraatweg 38', lat: 52.27408, lon: 4.97122 },
];
export const AVOID_M = 150;

// Molenweg: niet zuidelijker dan de ingang van het fort (dienstweg naar het fort, OSM-knoop 1483990158)
export const FORT_ENTRANCE = { osmNodeId: 1483990158, lat: 52.26918, lon: 4.97798 };
const beyondFort = (g, id) => g.nodes.get(id).lon > FORT_ENTRANCE.lon + 1e-6
  && (g.adj.get(id) ?? []).some((a) => g.ways.get(a.wayId).tags.name === 'Molenweg');

// Tussenpunten: de route legt elk punt op de dichtstbijzijnde knoop van de genoemde straat.
// Westelijk, door de woonwijken: veel kruispunten om routetechnieken te oefenen.
const WAYPOINTS = JSON.parse(process.env.WP ?? 'null') ?? [
  { street: 'Proostdijstraat', lat: 52.26942, lon: 4.97062 },
  { street: 'Torenlaan', lat: 52.27112, lon: 4.96974 },
  { street: 'Stigterhof', lat: 52.27079, lon: 4.96467 },
  { street: 'Nellestein', lat: 52.26944, lon: 4.96804 },
  { street: 'Jan Trouwstraat', lat: 52.26817, lon: 4.96847 },
  { street: 'Koppelrust', lat: 52.26661, lon: 4.96643 },
  { street: 'Lindewetering', lat: 52.26538, lon: 4.96813 },
  { street: 'Slotplaats', lat: 52.26421, lon: 4.97160 },
  { street: 'Omloop', lat: 52.26560, lon: 4.97212 },
  { street: 'Henk Oostveenstraat', lat: 52.26697, lon: 4.97236 },
  { street: 'Sandbergstraat', lat: 52.26781, lon: 4.97657 },
  { street: 'Angsteloord', lat: 52.26921, lon: 4.97486, osmNodeId: 45960716 }, // westeinde: geen heen-en-terug
];

function dijkstra(g, from, to, used) {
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
      const v = arm.neighbor, pv = g.nodes.get(v);
      if (AVOID.some((s) => haversineM(s, pv) < AVOID_M) || beyondFort(g, v)) continue;
      const t = g.ways.get(arm.wayId).tags;
      if (arm.cls === 'excluded' || t.access === 'private' || t.access === 'no' || t.foot === 'no') continue;
      let f = arm.cls === 'countable' || isRoadside(t) ? 1 : 5;
      if (['motorway', 'motorway_link', 'trunk', 'trunk_link'].includes(t.highway)) continue;
      if (['primary', 'secondary'].includes(t.highway)) f = 4;
      if (used.has(`${u}>${v}`) || used.has(`${v}>${u}`)) f *= 8;
      const nd = d + f * haversineM(g.nodes.get(u), pv);
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, [u, arm.wayId]); push([nd, v]); }
    }
  }
  if (!prev.has(to)) throw new Error(`geen pad ${from} → ${to}`);
  const nodes = [to], wayIds = [];
  for (let c = to; c !== from;) { const [p, w] = prev.get(c); nodes.unshift(p); wayIds.unshift(w); c = p; }
  return { nodes, wayIds };
}

function nearestNode(g, p) {
  let best = null, bd = Infinity;
  for (const [id, arms] of g.adj) {
    if (!arms.some((a) => a.cls === 'countable' && (!p.street || g.ways.get(a.wayId).tags.name === p.street))) continue;
    const d = haversineM(p, g.nodes.get(id));
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

const json = JSON.parse(fs.readFileSync(OVERPASS_FILE, 'utf8'));
const g = buildGraph(json);
const stops = [ENTRANCE, ...OUT_VIA, ...WAYPOINTS, IN_VIA, ENTRANCE];
const snapped = stops.map((w) => w.osmNodeId ?? nearestNode(g, w));
const nodes = [snapped[0]], wayIds = [];
for (let i = 1; i < snapped.length; i++) {
  const used = new Set();
  for (let k = 1; k < nodes.length; k++) used.add(`${nodes[k - 1]}>${nodes[k]}`);
  const r = dijkstra(g, snapped[i - 1], snapped[i], used);
  nodes.push(...r.nodes.slice(1)); wayIds.push(...r.wayIds);
}
// midden zandbak → ingang → (wegennet) → ingang → midden zandbak
const pts = [START, ...nodes.map((id) => g.nodes.get(id)), START].map(({ lat, lon }) => ({ lat, lon }));
let total = 0;
for (let i = 1; i < pts.length; i++) total += haversineM(pts[i - 1], pts[i]);
const minAvoid = AVOID.map((s) => Math.round(Math.min(...pts.map((p) => haversineM(s, p)))));
const names = [];
for (const id of wayIds) { const n = g.ways.get(id).tags.name ?? `(${g.ways.get(id).tags.highway})`; if (names.at(-1) !== n) names.push(n); }
let dup = 0; const seen = new Set();
for (let i = 1; i < nodes.length; i++) { const k = [nodes[i - 1], nodes[i]].sort().join('-'); if (seen.has(k)) dup += haversineM(g.nodes.get(nodes[i - 1]), g.nodes.get(nodes[i])); seen.add(k); }
// heen-en-terug: een knoop waar de route direct omkeert (A → B → A)
const reversals = nodes.slice(1, -1).filter((_, i) => nodes[i] === nodes[i + 2]).length;
console.log(`Lengte: ${(total / 1000).toFixed(2)} km, ${pts.length} punten, dubbel gelopen: ${Math.round(dup)} m, omkeerpunten: ${reversals}`);
console.log(`Start→speeltuin: ${Math.round(haversineM(START, pts[0]))} m; start=finish: ${haversineM(pts[0], pts.at(-1)).toFixed(1)} m`);
AVOID.forEach((s, i) => console.log(`Afstand tot ${s.name}: ${minAvoid[i]} m`));
const crossings = nodes.slice(1, -1).filter((id) => (g.adj.get(id) ?? []).filter((a) => a.cls === 'countable').length >= 3).length;
console.log(`Kruisingen onderweg (knopen met >= 3 telbare armen): ${crossings}, gemiddeld elke ${Math.round(total / crossings)} m`);
console.log(`Molenweg voorbij de fortingang: ${nodes.filter((id) => beyondFort(g, id)).length} knopen`);
console.log('Route: ' + names.join(' → '));

const trk = pts.map((p) => `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"></trkpt>`).join('\n');
fs.writeFileSync(OUT, `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="HikeTracker make-route-speeltuin" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Rondje Abcoude vanaf speeltuin Raadhuisplein (${(total / 1000).toFixed(1)} km)</name></metadata>
  <wpt lat="${START.lat}" lon="${START.lon}"><name>Start/finish: ${START.name}</name></wpt>
  <trk>
    <name>Rondje Abcoude vanaf speeltuin Raadhuisplein</name>
    <trkseg>
${trk}
    </trkseg>
  </trk>
</gpx>
`);
console.log(`Geschreven: ${path.relative(ROOT, OUT)}`);
if (process.env.PREVIEW_JS) fs.writeFileSync(process.env.PREVIEW_JS, `const R=${JSON.stringify({ pts: pts.map((p) => [p.lat, p.lon]), avoid: AVOID, start: START })};`);
