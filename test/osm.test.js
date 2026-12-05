import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOverpassQuery, routeBbox, fetchOverpass, fetchOverpassAny, OVERPASS_ENDPOINTS, OVERPASS_WAITS_MS, clipToBbox, classifyWay, privateAreas, buildGraph } from '../server/geo/osm.js';
import { readFileSync } from 'node:fs';
import { parseGpx } from '../server/geo/gpx.js';
import { findJunctions } from '../server/geo/junctions.js';

const cases = [
  // R12: stoepen en oversteken
  [{ highway: 'footway', footway: 'sidewalk' }, 'uncountable'],
  [{ highway: 'footway', footway: 'crossing' }, 'uncountable'],
  [{ highway: 'footway', footway: 'traffic_island' }, 'uncountable'],
  [{ highway: 'cycleway', cycleway: 'crossing' }, 'uncountable'],
  [{ highway: 'path', path: 'crossing' }, 'uncountable'],
  [{ highway: 'footway', crossing: 'zebra' }, 'uncountable'],
  [{ highway: 'cycleway', crossing: 'traffic_signals' }, 'uncountable'],
  [{ highway: 'path', crossing: 'unmarked' }, 'uncountable'],
  [{ highway: 'footway', crossing: 'no' }, 'countable'],
  [{ highway: 'residential', crossing: 'zebra' }, 'countable'],
  [{ highway: 'footway' }, 'countable'],
  [{ highway: 'construction' }, 'excluded'], [{ highway: 'proposed' }, 'excluded'],
  [{ highway: 'platform' }, 'excluded'], [{ highway: 'corridor' }, 'excluded'],
  [{ highway: 'elevator' }, 'excluded'], [{ highway: 'abandoned' }, 'excluded'],
  [{ highway: 'razed' }, 'excluded'], [{ highway: 'pedestrian', area: 'yes' }, 'excluded'],
  [{ highway: 'footway', indoor: 'yes' }, 'excluded'],
  ...['private', 'no', 'customers', 'delivery'].flatMap((v) => [
    [{ highway: 'path', access: v }, 'uncountable'], [{ highway: 'path', foot: v }, 'uncountable']]),
  ...['driveway', 'parking_aisle', 'drive-through', 'emergency_access'].map((v) => [{ highway: 'service', service: v }, 'uncountable']),
  [{ highway: 'track', private: 'yes' }, 'uncountable'],
  [{ highway: 'service' }, 'countable'],
  [{ highway: 'footway', access: 'no', foot: 'designated' }, 'countable'],
  [{ highway: 'path', access: 'yes' }, 'countable'],
  [{ highway: 'path', foot: 'yes' }, 'countable'],
];
for (const [tags, exp] of cases) test(`classifyWay ${JSON.stringify(tags)} -> ${exp}`, () => assert.equal(classifyWay(tags), exp));

test('query has bbox S,W,N,E and private areas, out geom', () => {
  const q = buildOverpassQuery({ south: 52.1, west: 4.9, north: 52.3, east: 5.0 });
  assert.match(q, /way\["highway"\]\(52\.1,4\.9,52\.3,5\)/);
  assert.match(q, /access"~"\^\(private\|no\)\$"/);
  assert.match(q, /relation/);
  assert.match(q, /out geom;$/);
  assert.doesNotMatch(q, /out[^;]*b(ids|tags)b/);
});

test('routeBbox buffers', () => {
  const b = routeBbox([{ lat: 52, lon: 5 }, { lat: 52.01, lon: 5.01 }], 100);
  assert.ok(b.south < 52 && b.south > 51.998 && b.north > 52.01 && b.west < 5 && b.east > 5.01);
});

const way = (id, nodes, tags, coords) => ({ type: 'way', id, nodes, tags,
  geometry: coords ?? nodes.map((n) => ({ lat: 52 + n * 0.001, lon: 5 })) });

test('T-junction: node 1 has 3 arms; excluded way gives no edges', () => {
  const g = buildGraph({ elements: [
    way(10, [2, 1], { highway: 'footway' }), way(11, [1, 3], { highway: 'footway' }),
    way(12, [1, 4], { highway: 'path' }, [{ lat: 52.001, lon: 5 }, { lat: 52.001, lon: 5.001 }]),
    way(13, [1, 5], { highway: 'proposed' }, [{ lat: 52.001, lon: 5 }, { lat: 52.002, lon: 5.002 }]),
  ] });
  assert.equal(g.adj.get(1).length, 3);
  assert.equal(g.adj.has(5), false);
  assert.equal(g.ways.get(10).cls, 'countable');
  assert.deepEqual(g.nodes.get(1), { lat: 52.001, lon: 5 });
});

test('duplicate edge via two ways keeps best cls', () => {
  const g = buildGraph({ elements: [
    way(20, [1, 2], { highway: 'service', service: 'driveway' }), way(21, [2, 1], { highway: 'footway' })] });
  assert.equal(g.adj.get(1).length, 1);
  assert.equal(g.adj.get(1)[0].cls, 'countable');
  assert.equal(g.adj.get(1)[0].wayId, 21);
});

const square = [[52, 5], [52, 5.01], [52.01, 5.01], [52.01, 5], [52, 5]].map(([lat, lon]) => ({ lat, lon }));
const inside = [{ lat: 52.004, lon: 5.004 }, { lat: 52.006, lon: 5.006 }];
const area = { type: 'way', id: 99, nodes: [90, 91, 92, 93, 90], tags: { landuse: 'residential', access: 'private' }, geometry: square };

test('path in private area is uncountable unless foot=designated', () => {
  assert.equal(privateAreas({ elements: [area] }).length, 1);
  const g = buildGraph({ elements: [area, way(30, [1, 2], { highway: 'path' }, inside), way(31, [3, 4], { highway: 'path', foot: 'designated' }, inside)] });
  assert.equal(g.ways.get(30).cls, 'uncountable');
  assert.equal(g.ways.get(31).cls, 'countable');
  assert.equal(g.ways.has(99), false);
});

test('private multipolygon relation uses outer members', () => {
  const rel = { type: 'relation', id: 7, tags: { leisure: 'park', access: 'no', type: 'multipolygon' },
    members: [{ type: 'way', role: 'outer', geometry: square }] };
  const g = buildGraph({ elements: [rel, way(40, [1, 2], { highway: 'path' }, inside)] });
  assert.equal(g.ways.get(40).cls, 'uncountable');
});

test('fetchOverpass posts data and maps errors (stubbed fetch)', async (t) => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  let seen;
  globalThis.fetch = async (url, opts) => { seen = { url, opts }; return { ok: true, json: async () => ({ elements: [] }) }; };
  assert.deepEqual(await fetchOverpass('http://x/api', 'Q'), { elements: [] });
  assert.equal(seen.opts.method, 'POST');
  assert.equal(String(seen.opts.body), 'data=Q');
  assert.equal(seen.opts.headers['User-Agent'], 'HikeTracker/1.0 (self-hosted scouting app)');
  assert.equal(seen.opts.headers.Accept, 'application/json');
  globalThis.fetch = async () => ({ ok: false, status: 504 });
  await assert.rejects(fetchOverpass('http://x', 'Q'), { message: 'Kaartdata (Overpass) niet bereikbaar' });
  globalThis.fetch = async () => { throw new TypeError('net'); };
  await assert.rejects(fetchOverpass('http://x', 'Q'), { message: 'Kaartdata (Overpass) niet bereikbaar' });
  globalThis.fetch = async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } });
  await assert.rejects(fetchOverpass('http://x', 'Q'), { message: 'Kaartdata (Overpass) niet bereikbaar' });
});

test('Overpass-endpoints: overpass-api.de → kumi → private.coffee, geen maps.mail.ru', () => {
  assert.deepEqual(OVERPASS_ENDPOINTS, ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter']);
  assert.ok(!OVERPASS_ENDPOINTS.some((u) => u.includes('mail.ru')));
});

test('fetchOverpassAny: HTTP 200 met HTML of foutmelding → volgende endpoint; alles faalt → fout', async (t) => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  const html = '<?xml version="1.0"?><html><body><p>runtime error: open64: 0 Success</p></body></html>';
  const asResponse = (body) => ({ ok: true, status: 200, json: async () => JSON.parse(body) });
  const tried = [];
  const bodies = { a: html, b: JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' }),
    c: JSON.stringify({ elements: [{ type: 'way', id: 1 }] }) };
  globalThis.fetch = async (url) => { tried.push(url); return asResponse(bodies[url]); };
  assert.deepEqual(await fetchOverpassAny('Q', ['a', 'b', 'c'], { waitMs: 0 }), { elements: [{ type: 'way', id: 1 }] });
  assert.deepEqual(tried, ['a', 'b', 'c']);
  globalThis.fetch = async () => asResponse(html);
  await assert.rejects(fetchOverpassAny('Q', ['a', 'b'], { waitMs: 0 }), { message: 'Kaartdata (Overpass) niet bereikbaar' });
  globalThis.fetch = async () => asResponse('{"version":0.6}'); // geen elements
  await assert.rejects(fetchOverpassAny('Q', ['a'], { waitMs: 0 }), { message: 'Kaartdata (Overpass) niet bereikbaar' });
});

// Ronde 2 Taak 1: herhaalpogingen met oplopende wachttijd en foutsoort.
const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body,
  json: async () => JSON.parse(body) });

test('Ronde 2 T1: eerst 502, tweede poging op hetzelfde endpoint lukt; wachttijden lopen op', async (t) => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  let n = 0;
  globalThis.fetch = async () => (++n === 1 ? resp(502, 'Bad Gateway') : resp(200, '{"elements":[{"type":"way","id":7}]}'));
  const waits = [], attempts = [];
  const json = await fetchOverpassAny('Q', ['a'], { waitMs: 0, onWait: (ms, a) => waits.push([ms, a]),
    onAttempt: (a, max) => attempts.push([a, max]) });
  assert.deepEqual(json, { elements: [{ type: 'way', id: 7 }] });
  assert.equal(n, 2);
  assert.deepEqual(attempts, [[1, 4], [2, 4]]);
  assert.equal(waits.length, 1);
  assert.deepEqual(OVERPASS_WAITS_MS, [10_000, 30_000, 60_000]);
  assert.ok(OVERPASS_WAITS_MS[0] < OVERPASS_WAITS_MS[1] && OVERPASS_WAITS_MS[1] < OVERPASS_WAITS_MS[2]);
});

test('Ronde 2 T1: foutsoort — runtime error → storing; 502/503/504/429 → overbelast; time-out; geen verbinding', async (t) => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  const html = '<html><body><p>runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base</p></body></html>';
  globalThis.fetch = async () => resp(200, html);
  await assert.rejects(fetchOverpassAny('Q', ['a', 'b'], { waitMs: 0 }), (e) => e.kind === 'storing' && /osm3s_osm_base/.test(e.detail));
  for (const s of [502, 503, 504, 429]) {
    let n = 0;
    globalThis.fetch = async () => { n++; return resp(s, 'busy'); };
    await assert.rejects(fetchOverpassAny('Q', ['a'], { waitMs: 0 }), (e) => e.kind === 'overbelast' && e.detail.includes(String(s)));
    assert.equal(n, 4, 'standaard 4 pogingen');
  }
  globalThis.fetch = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
  await assert.rejects(fetchOverpassAny('Q', ['a'], { waitMs: 0, retries: 0 }), { kind: 'time-out' });
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(fetchOverpassAny('Q', ['a'], { waitMs: 0, retries: 1 }), { kind: 'geen-verbinding' });
  // één endpoint overbelast, ander storing → overbelast (die server doet het in principe wel)
  globalThis.fetch = async (u) => (u === 'a' ? resp(502, '') : resp(200, html));
  await assert.rejects(fetchOverpassAny('Q', ['a', 'b'], { waitMs: 0 }), { kind: 'overbelast' });
});

test('Ronde 2 T1: clipToBbox houdt alleen elementen die de bbox raken; kruispunten demo gelijk', () => {
  const demo = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
  const route = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8')).points;
  const small = clipToBbox(demo, routeBbox(route, 100));
  assert.ok(small.elements.length <= demo.elements.length);
  const opts = { matchToleranceM: 12, mergeM: 5 };
  assert.deepEqual(findJunctions(route, small, opts), findJunctions(route, demo, opts));
  const far = { type: 'way', id: 1, nodes: [1, 2], tags: { highway: 'path' }, geometry: [{ lat: 10, lon: 10 }, { lat: 10.1, lon: 10 }] };
  assert.equal(clipToBbox({ elements: [far] }, { south: 52, west: 4, north: 53, east: 5 }).elements.length, 0);
});
