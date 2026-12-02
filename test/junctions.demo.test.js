// Regressietest kruispuntdetectie op de demoroute door Abcoude (Task 17, scenario's S1–S9).
// Alleen gecommitte fixtures; geen netwerk. Fixtures opnieuw maken: node scripts/make-demo-route.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findJunctions } from '../server/geo/junctions.js';
import { buildGraph } from '../server/geo/osm.js';
import { parseGpx } from '../server/geo/gpx.js';
import { haversineM } from '../server/geo/geo.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const overpass = JSON.parse(fx('demo-overpass.json'));
const scen = JSON.parse(fx('demo-scenarios.json'));
const S = scen.scenarios;
const { points } = parseGpx(fx('demo-route.gpx'));
const g = buildGraph(overpass);
const cps = findJunctions(points, overpass, { matchToleranceM: 12, mergeM: 5 });

// de route is gebouwd uit OSM-knopen; scenario-bestand legt de knoopvolgorde vast
const routeNodes = scen.routeNodeIds;
const cum = [0];
for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineM(points[i - 1], points[i]));
const inBox = (p, b) => p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;
const cpsAt = (id) => cps.filter((c) => c.osmNodeId === id);

test('demoroute: 6–9 km, alleen over bestaande OSM-wegen, instellingen = hike-standaard', () => {
  assert.deepEqual(scen.settings, { matchToleranceM: 12, mergeM: 5 });
  const len = cum.at(-1);
  assert.ok(len >= 6000 && len <= 9000, `lengte ${len}`);
  assert.equal(routeNodes.length, points.length);
  routeNodes.forEach((id, i) => assert.ok(haversineM(points[i], g.nodes.get(id)) < 0.05, `routepunt ${i} ligt niet op knoop ${id}`));
  for (let i = 1; i < routeNodes.length; i++) {
    const a = routeNodes[i - 1], b = routeNodes[i];
    const nb = (x) => g.adj.get(x).map((arm) => arm.neighbor);
    // direct verbonden, of via een knoop < 0,5 m (weggevallen bij het inlezen van de GPX)
    const ok = nb(a).includes(b) || nb(a).some((m) => nb(m).includes(b)
      && Math.min(haversineM(g.nodes.get(a), g.nodes.get(m)), haversineM(g.nodes.get(m), g.nodes.get(b))) < 0.5);
    assert.ok(ok, `geen OSM-way tussen ${routeNodes[i - 1]} en ${routeNodes[i]}`);
  }
});

test('elk osm-node-checkpoint ligt exact op een knoop van de fixture', () => {
  for (const c of cps.filter((c) => c.source === 'osm-node')) {
    const n = g.nodes.get(c.osmNodeId);
    assert.ok(n, `knoop ${c.osmNodeId} onbekend`);
    assert.equal(c.lat, n.lat); assert.equal(c.lon, n.lon);
  }
});

test('geen checkpoint waarvan alle zijarmen oprit/parkeerpad/privé zijn', () => {
  for (const c of cps.filter((c) => c.source === 'osm-node')) {
    // de passage van dit checkpoint: routepunt op deze knoop met de dichtstbijzijnde routeafstand
    let i = -1;
    routeNodes.forEach((id, k) => { if (id === c.osmNodeId && (i < 0 || Math.abs(cum[k] - c.routeDistanceM) < Math.abs(cum[i] - c.routeDistanceM))) i = k; });
    assert.ok(i >= 0, `checkpoint ${c.osmNodeId} niet op de route`);
    const used = new Set([routeNodes[i - 1], routeNodes[i + 1]]);
    const side = g.adj.get(c.osmNodeId).filter((a) => !used.has(a.neighbor));
    assert.ok(side.some((a) => a.cls === 'countable'), `checkpoint ${c.osmNodeId} heeft alleen niet-telbare zijarmen`);
  }
});

test('S1 dorpskern: ≥ 6 osm-node-checkpoints binnen de bebouwde kom, elk op een OSM-knoop', () => {
  const v = cps.filter((c) => c.source === 'osm-node' && inBox(c, S.S1.bbox));
  assert.ok(v.length >= 6, `${v.length}`);
  for (const c of v) assert.deepEqual({ lat: c.lat, lon: c.lon }, g.nodes.get(c.osmNodeId));
  for (const id of S.S1.osmNodeIds) assert.ok(cpsAt(id).length >= 1, `verwacht checkpoint op ${id}`);
});

test('S2 opritten/privé: geen checkpoint op knopen met alleen oprit/parkeer/privé-zijarmen', () => {
  assert.ok(S.S2.nodes.length >= 1);
  for (const n of S.S2.nodes) {
    assert.ok(routeNodes.includes(n.osmNodeId));
    for (const w of n.wayIds) assert.equal(g.ways.get(w).cls, 'uncountable', `way ${w}`);
    assert.equal(cpsAt(n.osmNodeId).length, 0, `checkpoint op ${n.osmNodeId}`);
  }
});

test('S3 rotonde: precies 1 roundabout-checkpoint per passage', () => {
  const rb = cps.filter((c) => c.source === 'roundabout');
  assert.ok(rb.length >= 1);
  assert.deepEqual(rb.map((c) => c.osmWayId), S.S3.roundaboutCheckpoints.map((c) => c.osmWayId));
  // per passage één checkpoint: geen twee roundabout-checkpoints van dezelfde ring binnen 200 m route
  for (let i = 1; i < rb.length; i++) {
    if (rb[i].osmWayId === rb[i - 1].osmWayId) assert.ok(rb[i].routeDistanceM - rb[i - 1].routeDistanceM > 200);
  }
  // geen osm-node-checkpoints op de ringknopen zelf
  const ringNodes = new Set([...g.ways.values()].filter((w) => w.tags.junction === 'roundabout').flatMap((w) => w.nodeIds));
  assert.equal(cps.filter((c) => c.osmNodeId && ringNodes.has(c.osmNodeId)).length, 0);
});

test('S4 brug over de A2: geen checkpoint op de ongelijkvloerse kruising', () => {
  assert.ok(S.S4.crossings.length >= 1);
  for (const x of S.S4.crossings) {
    assert.ok(g.ways.get(x.bridgeWayId).tags.bridge);
    const near = cps.filter((c) => haversineM(c, x) <= 12);
    assert.equal(near.length, 0, `checkpoint bij brug ${x.bridgeWayId} × ${x.crossedWayId}`);
  }
});

test('S5 heen-en-terug: kruispunt aan het begin van het doodlopende stuk levert 2 checkpoints', () => {
  const s = S.S5.stubs[0];
  assert.ok(s);
  const visits = routeNodes.filter((id) => id === s.junctionNodeId).length;
  assert.equal(visits, 2);
  const here = cpsAt(s.junctionNodeId);
  assert.equal(here.length, 2);
  assert.ok(here[1].routeDistanceM - here[0].routeDistanceM >= 2 * s.stubLengthM - 1);
  assert.equal(cpsAt(s.deadEndNodeId).length, 0);
});

test('S6 buitengebied: ≥ 800 m route met hoogstens 1 checkpoint', () => {
  const { fromM, toM } = S.S6;
  assert.ok(toM - fromM >= 800);
  const inside = cps.filter((c) => c.routeDistanceM > fromM + 0.5 && c.routeDistanceM < toM - 0.5);
  assert.ok(inside.length <= 1, `${inside.length} checkpoints in ${fromM}–${toM}`);
});

test('S7 mix van wegtypes: voet/fietspad én woonstraat gevolgd, kruispunten op beide', () => {
  const types = S.S7.followedHighwayTypes;
  assert.ok(types.residential > 0);
  assert.ok((types.footway ?? 0) + (types.cycleway ?? 0) + (types.path ?? 0) > 0);
  assert.ok(S.S7.checkpointsOnFootish.length >= 1 && S.S7.checkpointsOnResidential.length >= 1);
  for (const id of [...S.S7.checkpointsOnFootish, ...S.S7.checkpointsOnResidential]) assert.ok(cpsAt(id).length >= 1, `${id}`);
});

test('S8 gelijkvloerse oversteek van de Molenweg: 1 checkpoint op de kruising', () => {
  const x = S.S8.crossings.find((c) => c.roadNames.includes('Molenweg'));
  assert.ok(x);
  assert.equal(cpsAt(x.osmNodeId).length, 1);
  const i = routeNodes.indexOf(x.osmNodeId);
  const near = cps.filter((c) => Math.abs(c.routeDistanceM - cum[i]) < 5);
  assert.equal(near.length, 1);
});

test('S9 rondroute: start en finish < 15 m van elkaar', () => {
  assert.ok(haversineM(points[0], points.at(-1)) < 15);
});
