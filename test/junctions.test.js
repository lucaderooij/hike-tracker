import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { findJunctions } from '../server/geo/junctions.js';
import { haversineM } from '../server/geo/geo.js';

const dir = new URL('./fixtures/junctions/', import.meta.url);
const load = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));
const run = (name, opts) => { const f = load(name); return findJunctions(f.route, f.overpass, opts); };
const nodeCoord = (f, id) => {
  for (const w of f.overpass.elements) { const i = w.nodes.indexOf(id); if (i >= 0) return w.geometry[i]; }
};

test('rechtdoor_T: 1 checkpoint exact op de node', () => {
  const f = load('rechtdoor_T');
  const cps = run('rechtdoor_T');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'osm-node');
  assert.equal(cps[0].osmNodeId, 2);
  assert.ok(haversineM(cps[0], nodeCoord(f, 2)) < 0.01);
});
test('oprit: zijarm service=driveway -> 0', () => assert.equal(run('oprit').length, 0));
test('prive_pad: zijarm access=private -> 0', () => assert.equal(run('prive_pad').length, 0));
test('parallel_pad: kruising op parallel pad 10 m naast de route -> 0', () => assert.equal(run('parallel_pad').length, 0));
test('gps_afwijking: route 6 m naast pad -> checkpoint op node', () => {
  const f = load('gps_afwijking');
  const cps = run('gps_afwijking');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'osm-node');
  assert.ok(haversineM(cps[0], nodeCoord(f, 2)) < 0.01);
});
test('dubbele_passage: 2 checkpoints, zelfde node, andere routeafstand', () => {
  const cps = run('dubbele_passage');
  assert.equal(cps.length, 2);
  assert.equal(cps[0].osmNodeId, 2); assert.equal(cps[1].osmNodeId, 2);
  assert.ok(cps[1].routeDistanceM - cps[0].routeDistanceM > 100);
});
test('veld_kruising: 1 crossing op het snijpunt', () => {
  const f = load('veld_kruising');
  const cps = run('veld_kruising');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'crossing');
  assert.equal(cps[0].osmWayId, 10);
  const mid = { lat: (f.route[0].lat + f.route[1].lat) / 2, lon: (f.route[0].lon + f.route[1].lon) / 2 };
  assert.ok(haversineM(cps[0], mid) < 0.5);
});
test('samenvoegen: 3 m uit elkaar -> 1 (mergeM 5), 2 (mergeM 0)', () => {
  assert.equal(run('samenvoegen').length, 1);
  assert.equal(run('samenvoegen', { matchToleranceM: 12, mergeM: 0 }).length, 2);
});
test('rotonde: 1 checkpoint op het zwaartepunt', () => {
  const f = load('rotonde');
  const cps = run('rotonde');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'roundabout');
  assert.equal(cps[0].osmWayId, 20);
  assert.ok(haversineM(cps[0], f.centroid) <= 1);
});
test('brug: route over brug / onder brug door -> 0', () => {
  assert.equal(run('brug_over').length, 0);
  assert.equal(run('brug_onder').length, 0);
});
test('doodlopend: doodlopende zijstraat telt als arm -> 1', () => {
  const cps = run('doodlopend');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'osm-node');
});
test('resultaat altijd gesorteerd, seq 0..n-1', () => {
  for (const file of readdirSync(dir)) {
    for (const mergeM of [0, 5]) {
      const cps = run(file.replace('.json', ''), { matchToleranceM: 12, mergeM });
      cps.forEach((c, i) => {
        assert.equal(c.seq, i);
        if (i) assert.ok(c.routeDistanceM >= cps[i - 1].routeDistanceM);
      });
    }
  }
});

// --- Fix-ronde 1: op OSM-knopen gesnapte routes en niet-asparallelle geometrie ---
test('snap_bocht60: bocht van 60° in een degree-2 knoop -> 0', () => assert.equal(run('snap_bocht60').length, 0));
test('snap_heen_terug: heen-en-terug over een zijtak -> 2 osm-node, zelfde node', () => {
  const cps = run('snap_heen_terug');
  assert.equal(cps.length, 2);
  assert.ok(cps.every((c) => c.source === 'osm-node' && c.osmNodeId === 2));
  assert.ok(cps[1].routeDistanceM - cps[0].routeDistanceM > 100);
});
test('snap_rotonde_gesplitst: rotonde in 2 ways, ongelijke knopen -> 1 roundabout op het midden', () => {
  const f = load('snap_rotonde_gesplitst');
  const cps = run('snap_rotonde_gesplitst');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'roundabout');
  assert.ok(haversineM(cps[0], f.centroid) <= 1);
});
for (const off of [6, 7, 8]) {
  test(`snap_stoep_${off}: apart gemapt trottoir op ${off} m met zijtak -> 0`, () => assert.equal(run(`snap_stoep_${off}`).length, 0));
}
test('snap_bocht_na_kruising: weg buigt 45° 5 m na de knoop -> 1 osm-node', () => {
  const cps = run('snap_bocht_na_kruising');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'osm-node');
  assert.equal(cps[0].osmNodeId, 2);
});
test('rot37: geroteerde T-kruising en rotonde', () => {
  const f = load('rot37_rechtdoor_T');
  const t = run('rot37_rechtdoor_T');
  assert.equal(t.length, 1);
  assert.ok(haversineM(t[0], nodeCoord(f, 2)) < 0.01);
  const r = run('rot37_rotonde');
  assert.equal(r.length, 1);
  assert.equal(r[0].source, 'roundabout');
  assert.ok(haversineM(r[0], load('rot37_rotonde').centroid) <= 1);
});

// --- Fix-ronde 2 ---
test('snap_oprit_vork20: oprit splitst 20° af van rechte weg -> 0', () => assert.equal(run('snap_oprit_vork20').length, 0));
test('snap_prive_vork28: privépad splitst 28° af -> 0', () => assert.equal(run('snap_prive_vork28').length, 0));
test('snap_bocht60_oprit27: bocht 60° met oprit 27° naast uitgaande richting -> 0', () => assert.equal(run('snap_bocht60_oprit27').length, 0));
test('veld_bij_T: veldroute kruist pad 8 m van een T-knoop -> 1 crossing', () => {
  const cps = run('veld_bij_T');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].source, 'crossing');
});

test('R12 alleen_oversteek: weg langs knoop waar alleen een footway=crossing aansluit → 0 checkpoints', () => {
  assert.equal(run('alleen_oversteek').length, 0);
});

test('R12 oversteek_met_stoepen: precies 1 checkpoint op de wegknoop, niet op de stoepknopen', () => {
  const cps = run('oversteek_met_stoepen');
  assert.equal(cps.length, 1);
  assert.equal(cps[0].osmNodeId, 2);
});
