import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shortestPath } from '../server/geo/shortestPath.js';
import { buildWalkGraph, isWalkable } from '../server/services/walkGraph.js';
import { haversineM } from '../server/geo/geo.js';

const json = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
const graph = buildWalkGraph(json);
const way = (id) => json.elements.find((e) => e.type === 'way' && e.id === id);
const wayLen = (w) => w.geometry.slice(1).reduce((s, g, i) => s + haversineM(w.geometry[i], g), 0);

test('walk filter: private/no out, oneway irrelevant, motorway out', () => {
  assert.equal(isWalkable({ highway: 'track', access: 'private' }), false);
  assert.equal(isWalkable({ highway: 'tertiary', foot: 'no' }), false);
  assert.equal(isWalkable({ highway: 'service', access: 'private', foot: 'yes' }), true);
  assert.equal(isWalkable({ highway: 'residential', oneway: 'yes' }), true);
  assert.equal(isWalkable({ highway: 'motorway' }), false);
});

test('path between two known nodes = way length ±1 % (Voordijk)', () => {
  const w = way(7048045); // fietspad Voordijk, foot=yes, 30 knopen
  const a = w.geometry[0], b = w.geometry.at(-1);
  const r = shortestPath(graph, a, b);
  assert.ok(r);
  const expected = wayLen(w);
  assert.ok(Math.abs(r.distanceM - expected) / expected < 0.01, `${r.distanceM} vs ${expected}`);
  assert.deepEqual(r.path[0], [a.lat, a.lon]);
  // pad volgt de weg: segmenten zijn kort, niet hemelsbreed
  assert.ok(r.path.length >= w.geometry.length);
  assert.ok(r.distanceM > haversineM(a, b));
});

test('reverse direction gives same length (no oneway)', () => {
  const w = way(7048208); // oneway=yes
  const a = w.geometry[0], b = w.geometry.at(-1);
  const f = shortestPath(graph, a, b), r = shortestPath(graph, b, a);
  assert.ok(Math.abs(f.distanceM - r.distanceM) < 0.5);
});

test('no path over a private way', () => {
  const w = way(33069965); // track, access=private
  assert.equal(isWalkable(w.tags), false);
  const a = w.geometry[0], b = w.geometry.at(-1);
  const r = shortestPath(graph, a, b);
  assert.ok(r, 'detour over public ways exists');
  const interior = new Set(w.geometry.slice(1, -1).map((g) => `${g.lat},${g.lon}`));
  assert.ok(!r.path.slice(1, -1).some(([lat, lon]) => interior.has(`${lat},${lon}`)));
  assert.ok(r.distanceM > wayLen(w) * 1.01);
});

test('ways inside private terrain without own access tags are not walkable (staff parking)', () => {
  const k = ([lat, lon]) => `${lat},${lon}`;
  const edges = new Set(graph.edges.flatMap(([i, j]) => [`${k(graph.nodes[i])}|${k(graph.nodes[j])}`, `${k(graph.nodes[j])}|${k(graph.nodes[i])}`]));
  for (const id of [164753716, 164753702]) {
    const g = way(id).geometry;
    assert.equal(way(id).tags.access, undefined);
    const inGraph = g.slice(1).some((p, i) => edges.has(`${g[i].lat},${g[i].lon}|${p.lat},${p.lon}`));
    assert.equal(inGraph, false, `way ${id} in graph`);
  }
});

test('point > 150 m from any road → null; partial edges count', () => {
  const w = way(7048045);
  assert.equal(shortestPath(graph, { lat: 52.40, lon: 4.95 }, w.geometry[0]), null);
  assert.equal(shortestPath(graph, w.geometry[0], { lat: 52.40, lon: 4.95 }), null);
  // middenin één segment → afstand is het deel van dat segment
  const [g0, g1] = w.geometry;
  const mid = { lat: (g0.lat + g1.lat) / 2, lon: (g0.lon + g1.lon) / 2 };
  const r = shortestPath(graph, g0, mid);
  assert.ok(Math.abs(r.distanceM - haversineM(g0, g1) / 2) < 0.5);
  assert.equal(shortestPath({ nodes: [], edges: [] }, g0, g1), null);
});
