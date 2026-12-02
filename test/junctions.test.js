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
