import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { clockState } from '../server/logic/clock.js';
import { computeProgress } from '../server/logic/progress.js';
import { teamDistanceM } from '../server/logic/distance.js';

// Rechte route noord: 0.001° lat ≈ 111 m. Start (52.300,4.950), finish (52.310,4.950) ≈ 1112 m.
const LON = 4.95;
const at = (i) => ({ lat: 52.3 + i * 0.001, lon: LON });

function fakeRealtime() {
  const emits = [];
  const rec = (name) => (...args) => emits.push({ name, args });
  return { emits, emitLocation: rec('location'), emitProgress: rec('progress'), emitClock: rec('clock'),
    emitAlert: rec('alert'), emitHike: rec('hike'), emitDistance: rec('distance') };
}

function setup({ route, cps, routeLengthM }) {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'Test' });
  repo.setRoute(hikeId, route.map((p) => [p.lat, p.lon]), routeLengthM);
  repo.replaceCheckpoints(hikeId, cps);
  repo.setHikeStatus(hikeId, 'active');
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const clock = { t: 10_000_000 };
  const realtime = fakeRealtime();
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const team = { role: 'team', teamId, hikeId };
  return { repo, hikeId, teamId, clock, realtime, tracking, team };
}

const straight = () => setup({
  route: [at(0), at(10)], routeLengthM: 1112,
  cps: [2, 5, 8].map((i, seq) => ({ seq, ...at(i), routeDistanceM: i * 111.2 })),
});
const fix = (p, ts, accuracy = 5) => ({ lat: p.lat, lon: p.lon, accuracy, ts });
const walk = (from, to, t0, step = 60_000) => {
  const out = [];
  for (let i = from; i <= to; i++) out.push(fix(at(i), t0 + (i - from) * step));
  return out;
};
// Uitbreiding Taak 1: klokstart = geïnterpoleerd passeren van de startcirkelrand (startRadiusM, standaard 30).
const cross = (p0, t0, p1, t1, R = 30) => {
  const s0 = at(0), d0 = haversineM(p0, s0), d1 = haversineM(p1, s0);
  return Math.round(t0 + (t1 - t0) * Math.min(1, Math.max(0, (R - d0) / (d1 - d0))));
};
const statuses = (s) => computeProgress(3, s.repo.listHits(s.teamId).map((h) => h.checkpointSeq)).statuses;

test('straight route with 3 checkpoints -> 3 hits', () => {
  const s = straight();
  const r = s.tracking.ingest(s.team, walk(0, 10, 9_000_000));
  assert.equal(r.accepted, 11);
  assert.deepEqual(statuses(s), ['hit', 'hit', 'hit']);
  assert.ok(s.realtime.emits.some((e) => e.name === 'progress'));
  const loc = s.realtime.emits.filter((e) => e.name === 'location');
  assert.equal(loc.length, 1); // alleen laatste fix van de batch
  assert.equal(loc[0].args[1].kind, 'team');
});

test('accuracy 80 on top of a checkpoint -> no hit', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(at(2), 9_000_000, 80)]);
  assert.equal(s.repo.listHits(s.teamId).length, 0);
  assert.equal(s.repo.listFixes({ hikeId: s.hikeId }).length, 1);
});

test('buffered fixes in reverse order give same result', () => {
  const a = straight(); const b = straight();
  a.tracking.ingest(a.team, walk(0, 10, 9_000_000));
  b.tracking.ingest(b.team, walk(0, 10, 9_000_000).reverse());
  const strip = (s) => s.repo.listHits(s.teamId).map((h) => [h.checkpointSeq, h.at]);
  assert.deepEqual(strip(b), strip(a));
  assert.deepEqual(a.repo.listClockEvents(a.teamId).map((e) => [e.type, e.at]),
    b.repo.listClockEvents(b.teamId).map((e) => [e.type, e.at]));
  // oudere fix na opslag wordt genegeerd
  assert.equal(b.tracking.ingest(b.team, [fix(at(3), 9_000_001)]).accepted, 0);
});

test('auto-start: in start circle then outside -> running, startedAt = ts second fix', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(at(0), 9_000_000), fix(at(1), 9_030_000)]);
  const st = clockState(s.repo.listClockEvents(s.teamId), s.clock.t);
  assert.equal(st.status, 'running');
  assert.equal(st.startedAt, cross(at(0), 9_000_000, at(1), 9_030_000));
  assert.equal(s.repo.listClockEvents(s.teamId)[0].by, 'auto');
  assert.ok(s.realtime.emits.some((e) => e.name === 'clock' && e.args[1] === s.teamId));
});

test('round route: finish 1 min after start -> no stop; after >50% and back -> stop', () => {
  // heen-en-terug: start = finish = at(0); keerpunt at(5); lengte 1112 m
  const s = setup({
    route: [at(0), at(5), at(0)], routeLengthM: 1112,
    cps: [{ seq: 0, ...at(2), routeDistanceM: 222 }, { seq: 1, ...at(5), routeDistanceM: 556 },
      { seq: 2, lat: 52.302, lon: 4.951, routeDistanceM: 890 }],
  });
  const t0 = 9_000_000;
  s.tracking.ingest(s.team, [fix(at(0), t0), fix(at(1), t0 + 10_000), fix(at(0), t0 + 60_000)]);
  assert.equal(clockState(s.repo.listClockEvents(s.teamId), s.clock.t).status, 'running');
  const seq = [];
  for (let i = 1; i <= 5; i++) seq.push(fix(at(i), t0 + 60_000 + i * 60_000));
  s.tracking.ingest(s.team, seq);
  assert.equal(clockState(s.repo.listClockEvents(s.teamId), s.clock.t).status, 'running');
  s.tracking.ingest(s.team, [fix(at(3), t0 + 500_000), fix(at(0), t0 + 600_000)]);
  const st = clockState(s.repo.listClockEvents(s.teamId), s.clock.t);
  assert.equal(st.status, 'finished');
  assert.equal(st.finishedAt, t0 + 600_000);
});

test('leiding fix is stored with leiding_name and not used for hits', () => {
  const s = straight();
  const r = s.tracking.ingest({ role: 'leiding', name: 'Anna' }, walk(0, 10, 9_000_000));
  assert.equal(r.accepted, 11);
  assert.equal(r.clock, undefined);
  const fx = s.repo.listFixes({ hikeId: s.hikeId });
  assert.equal(fx[0].leidingName, 'Anna'); assert.equal(fx[0].teamId, null);
  assert.equal(s.repo.listHits(s.teamId).length, 0);
  assert.deepEqual(s.repo.listClockEvents(s.teamId), []);
  const loc = s.realtime.emits.filter((e) => e.name === 'location');
  assert.equal(loc.length, 1); assert.equal(loc[0].args[1].kind, 'leiding'); assert.equal(loc[0].args[1].name, 'Anna');
});

test('invalid fixes dropped, ts clamped to now+60s', () => {
  const s = straight();
  const r = s.tracking.ingest(s.team, [{ lat: 'x', lon: 1, accuracy: 1, ts: 1 }, { lat: 91, lon: 1, accuracy: 1, ts: 1 },
    { lat: 1, lon: 1, accuracy: -1, ts: 1 }, fix(at(0), s.clock.t + 3_600_000)]);
  assert.equal(r.accepted, 1);
  assert.equal(s.repo.lastFix(s.teamId).ts, s.clock.t + 60_000);
  assert.equal(s.repo.lastFix(s.teamId).receivedAt, s.clock.t);
});

// ---- API ----
async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = async (path, body, token) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const get = async (path, token) => {
    const r = await fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json() };
  };
  const leiding = (await post('/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const hikeId = repo.createHike({ name: 'Abcoude' });
  repo.setRoute(hikeId, [[52.3, LON], [52.31, LON]], 1112);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...at(5), routeDistanceM: 556 }]);
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'ABCDEF' });
  repo.setHikeStatus(hikeId, 'active');
  const team = (await post('/api/auth/team', { code: 'ABCDEF', name: 'Piet', phone: '0611111111' })).body.token;
  const sockets = [];
  try { await fn({ base, post, get, repo, clock, leiding, team, hikeId, teamId, sockets }); } finally {
    sockets.forEach((s) => s.close());
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('POST /api/locations accepts team fixes and returns clock; status + live snapshot', () => withServer(
  async ({ post, get, repo, clock, leiding, team, hikeId, teamId }) => {
    const r = await post('/api/locations', { fixes: [fix(at(0), 9_000_000), fix(at(1), 9_010_000)] }, team);
    assert.equal(r.status, 200); assert.equal(r.body.accepted, 2); assert.equal(r.body.clock.status, 'running');
    const st = await get('/api/patrol/status', team);
    assert.equal(st.status, 200);
    assert.deepEqual(Object.keys(st.body).sort(), ['clock', 'hike', 'mijnFinishCode', 'naarFinish', 'patrolMap', 'postPauze', 'powerups', 'serverNow', 'team', 'techniques', 'wachtOpPost']);
    assert.equal(st.body.mijnFinishCode, false); // Ronde 5 Taak 3: QR uit → geen "Mijn finish-code"
    assert.deepEqual(st.body.team, { id: teamId, name: 'Rood', color: 'rood' });
    assert.deepEqual(st.body.hike, { name: 'Abcoude' });
    assert.equal((await get('/api/patrol/status', leiding)).status, 403);
    assert.equal((await post('/api/locations', { fixes: [fix(at(3), 9_020_000)] }, leiding)).body.accepted, 1);
    const live = await get(`/api/hikes/${hikeId}/live`, leiding);
    assert.equal(live.status, 200);
    assert.equal(live.body.teams[0].lastFix.ts, 9_010_000);
    assert.equal(live.body.teams[0].clock.status, 'running');
    assert.equal(live.body.teams[0].totalMs, live.body.teams[0].clock.elapsedMs);
    assert.deepEqual(live.body.teams[0].statuses, ['pending']);
    // Uitbreiding Taak 14: echt spoor (~1 m/s, 333 m) → distanceM > 0 en gelijk aan de herberekening.
    const walkOn = [2, 3, 4].map((i) => fix(at(i), 9_010_000 + (i - 1) * 111_000));
    assert.equal((await post('/api/locations', { fixes: walkOn }, team)).status, 200);
    // Ronde 2 Taak 16: /live neemt de afstand ≤ 25 s over (de 'distance'-push rekent exact); daarna weer exact.
    clock.t += 25_000;
    const live2 = (await get(`/api/hikes/${hikeId}/live`, leiding)).body.teams[0];
    assert.ok(live2.distanceM >= 200, String(live2.distanceM));
    assert.equal(live2.distanceM, teamDistanceM(repo.listFixes({ hikeId, teamId }), repo.listClockEvents(teamId),
      repo.getHike(hikeId).settings, clock.t));
    assert.equal(live.body.leiding[0].name, 'Anna');
    assert.equal(live.body.checkpoints.length, 1);
    assert.deepEqual(live.body.openAlerts, []);
    assert.equal((await get(`/api/hikes/${hikeId}/live`, team)).status, 403);
    const many = Array.from({ length: 501 }, (_, i) => fix(at(0), 9_100_000 + i));
    assert.equal((await post('/api/locations', { fixes: many }, team)).status, 400);
  }));

test('team of non-active hike -> 403; leiding without active hike -> 403', () => withServer(
  async ({ post, get, repo, leiding, team, hikeId }) => {
    repo.setHikeStatus(hikeId, 'finished');
    const r = await post('/api/locations', { fixes: [fix(at(0), 9_000_000)] }, team);
    assert.equal(r.status, 403); assert.deepEqual(r.body, { error: 'Deze hike is niet actief' });
    assert.equal((await get('/api/patrol/status', team)).status, 403);
    const l = await post('/api/locations', { fixes: [fix(at(0), 9_000_000)] }, leiding);
    assert.deepEqual([l.status, l.body], [403, { error: 'Er is geen actieve hike' }]);
  }));

test('R11: team token rejected after new code; malformed JSON -> 400', () => withServer(
  async ({ post, get, leiding, team, teamId }) => {
    assert.equal((await get('/api/patrol/status', team)).status, 200);
    assert.equal((await post(`/api/teams/${teamId}/new-code`, {}, leiding)).status, 200);
    const r = await get('/api/patrol/status', team);
    assert.deepEqual([r.status, r.body], [401, { error: 'Niet ingelogd' }]);
    assert.equal((await post('/api/locations', { fixes: [] }, team)).status, 401);
    const bad = await post('/api/locations', '{nope', leiding);
    assert.deepEqual([bad.status, bad.body], [400, { error: 'Ongeldige invoer' }]);
  }));

test('DoD: leiding socket gets location, team socket gets clock after ingest', () => withServer(
  async ({ base, post, leiding, team, teamId, sockets }) => {
    const connect = (token) => new Promise((resolve, reject) => {
      const s = ioc(base, { auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(s);
      s.on('connect', () => resolve(s)); s.on('connect_error', reject);
    });
    const ls = await connect(leiding);
    const ts = await connect(team);
    await new Promise((r) => setTimeout(r, 50)); // joins verwerkt
    const gotLoc = new Promise((r) => ls.on('location', r));
    const gotClock = new Promise((r) => ts.on('clock', r));
    const teamLoc = []; ts.on('location', (x) => teamLoc.push(x));
    await post('/api/locations', { fixes: [fix(at(0), 9_000_000), fix(at(1), 9_010_000)] }, team);
    const loc = await gotLoc; const c = await gotClock;
    assert.equal(loc.kind, 'team'); assert.equal(loc.id, teamId); assert.equal(loc.ts, 9_010_000);
    assert.equal(c.teamId, teamId); assert.equal(c.clock.status, 'running');
    assert.deepEqual(teamLoc, []);
    await assert.rejects(connect('garbage'));
  }));

test('socket handshake: alleen auth.token, geen cookie-fallback (CSWSH)', () => withServer(
  async ({ base, leiding, sockets }) => {
    const s = ioc(base, { transports: ['websocket'], reconnection: false,
      extraHeaders: { cookie: `ht_token=${leiding}`, origin: 'https://evil.example' } });
    sockets.push(s);
    await assert.rejects(new Promise((resolve, reject) => { s.on('connect', resolve); s.on('connect_error', reject); }));
  }));

// ---- fix round 1 ----
const clockOf = (s) => clockState(s.repo.listClockEvents(s.teamId), s.clock.t);

test('auto-start not missed when an inaccurate fix sits between start circle and outside', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(at(0), 9_000_000)]);
  s.tracking.ingest(s.team, [fix(at(1), 9_010_000, 80)]);
  s.tracking.ingest(s.team, [fix(at(2), 9_020_000), fix(at(3), 9_030_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'running'); assert.equal(st.startedAt, cross(at(0), 9_000_000, at(2), 9_020_000));
});

test('no false auto-start from an inaccurate fix inside the start circle', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(at(0), 9_000_000, 120), fix(at(1), 9_010_000)]);
  assert.equal(clockOf(s).status, 'not_started');
});

test('auto clock actions logged per event with detail', () => {
  const s = straight();
  s.tracking.ingest(s.team, walk(0, 10, 9_000_000));
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action.startsWith('clock.'));
  assert.deepEqual(log.map((l) => [l.action, l.actor, l.detail]), [
    ['clock.start', 'auto', { teamId: s.teamId, type: 'start', at: cross(at(0), 9_000_000, at(1), 9_060_000) }],
    ['clock.stop', 'auto', { teamId: s.teamId, type: 'stop', at: 9_600_000 }]]);
});

test('after Hervat-na-Stop no auto-stop until a good fix outside the finish circle', () => {
  const s = straight();
  s.tracking.ingest(s.team, walk(0, 10, 9_000_000));
  assert.equal(clockOf(s).status, 'finished');
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'resume', at: 9_700_000, by: 'Anna' });
  s.tracking.ingest(s.team, [fix(at(10), 9_710_000)]);
  s.tracking.ingest(s.team, [fix(at(10), 9_720_000), fix(at(10), 9_730_000, 90)]);
  assert.equal(clockOf(s).status, 'running');
  s.tracking.ingest(s.team, [fix(at(8), 9_740_000)]);
  s.tracking.ingest(s.team, [fix(at(10), 9_750_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'finished'); assert.equal(st.finishedAt, 9_750_000);
});

test('fixes older than 24 h are dropped', () => {
  const s = straight();
  const r = s.tracking.ingest(s.team, [fix(at(0), s.clock.t - 25 * 3_600_000), fix(at(0), s.clock.t - 1000)]);
  assert.equal(r.accepted, 1);
});

test('GET /api/auth/me rejects a revoked team token', () => withServer(async ({ post, get, leiding, team, teamId }) => {
  assert.equal((await get('/api/auth/me', team)).status, 200);
  await post(`/api/teams/${teamId}/new-code`, {}, leiding);
  assert.equal((await get('/api/auth/me', team)).status, 401);
  assert.equal((await get('/api/auth/me', leiding)).status, 200);
}));

test('leiding socket connected while no hike active gets location after (re)activation', () => withServer(
  async ({ base, post, repo, leiding, team, hikeId, sockets }) => {
    repo.setHikeStatus(hikeId, 'concept'); // geen actieve hike (heropenen bestaat niet meer, Ronde 2 Taak 8)
    const ls = await new Promise((resolve, reject) => {
      const s = ioc(base, { auth: { token: leiding }, transports: ['websocket'], reconnection: false });
      sockets.push(s); s.on('connect', () => resolve(s)); s.on('connect_error', reject);
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal((await post(`/api/hikes/${hikeId}/activate`, {}, leiding)).status, 200);
    const got = new Promise((r) => ls.on('location', r));
    assert.equal((await post('/api/locations', { fixes: [fix(at(0), 9_000_000)] }, team)).status, 200);
    assert.equal((await got).kind, 'team');
  }));

// ---- R15: heen-en-terug, terugweg 7 m naast de heenweg ----
test('R15: return-passage checkpoint 7 m from outbound is not hit on the way out; full walk hits all', () => {
  const E = 7 / (111195 * Math.cos(52.3 * Math.PI / 180));
  const north = (m) => 52.3 + m / 111195;
  const L = 1112;
  const route = [{ lat: north(0), lon: LON }, { lat: north(L), lon: LON }, { lat: north(L), lon: LON + E }, { lat: north(0), lon: LON + E }];
  const cps = [222, 556, 889].map((m, seq) => ({ seq, lat: north(m), lon: LON, routeDistanceM: m }));
  // terugweg-cp's liggen 25 m "vóór" (zuidelijker dan) een heenweg-cp en 7 m oostelijk
  [889, 556, 222].forEach((m, i) => cps.push({ seq: 3 + i, lat: north(m - 25), lon: LON + E, routeDistanceM: L + 7 + (L - (m - 25)) }));
  const s = setup({ route, cps, routeLengthM: 2 * L + 7 });
  s.clock.t = 20_000_000; // alle fixes in het verleden (geen ts-begrenzing)
  const fixes = [];
  let ts = 9_000_000;
  const leg = (from, to, n) => { for (let i = 0; i <= n; i++) {
    fixes.push({ lat: from.lat + (to.lat - from.lat) * i / n, lon: from.lon + (to.lon - from.lon) * i / n, accuracy: 5, ts });
    ts += 7_000; } };
  leg(route[0], route[1], 111); const outN = fixes.length; leg(route[2], route[3], 111);
  s.tracking.ingest(s.team, fixes.slice(0, outN));
  assert.deepEqual(s.repo.listHits(s.teamId).map((h) => h.checkpointSeq), [0, 1, 2]);
  s.tracking.ingest(s.team, fixes.slice(outN));
  assert.deepEqual(computeProgress(6, s.repo.listHits(s.teamId).map((h) => h.checkpointSeq)).statuses, Array(6).fill('hit'));
});

test('fast walk along the route is hit (map-matched); time gate (hike setting) only for unmatched fixes', () => {
  const onRoute = straight();
  onRoute.repo.updateHike(onRoute.hikeId, { settings: { maxSpeedMps: 30 } }); // simulatie ~11 m/s
  onRoute.tracking.ingest(onRoute.team, walk(0, 10, 9_000_000, 10_000));
  assert.deepEqual(statuses(onRoute), ['hit', 'hit', 'hit']);
  // route 1 km oostelijk: fixes matchen niet → R15-tijdpoort met de hike-instelling
  const mk = () => setup({ route: [{ lat: 52.3, lon: LON + 0.015 }, { lat: 52.31, lon: LON + 0.015 }], routeLengthM: 1112,
    cps: [2, 5, 8].map((i, seq) => ({ seq, ...at(i), routeDistanceM: i * 111.2 })) });
  const slow = mk();
  slow.tracking.ingest(slow.team, walk(0, 10, 9_000_000, 10_000));
  assert.equal(slow.repo.listHits(slow.teamId).length, 0);
  const fast = mk();
  fast.repo.updateHike(fast.hikeId, { settings: { maxSpeedMps: 30 } });
  fast.tracking.ingest(fast.team, walk(0, 10, 9_000_000, 10_000));
  assert.deepEqual(statuses(fast), ['hit', 'hit', 'hit']);
});

// ---- R17: map-matched routevoortgang + rotondestraal ----
import { readFileSync } from 'node:fs';
import { parseGpx } from '../server/geo/gpx.js';
import { findJunctions } from '../server/geo/junctions.js';
import { routeIndex } from '../server/geo/route.js';
import { haversineM } from '../server/geo/geo.js';

const O = { lat: 52.3, lon: 4.95 };
const M = (n, e) => ({ lat: O.lat + n / 111195, lon: O.lon + e / (111195 * Math.cos(O.lat * Math.PI / 180)) });
const lerp = (a, b, f) => ({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
/** Fixes langs een polyline met snelheid v (m/s), stap stepS; stops: [{atM, s}] (stilstaan op afstand atM). */
const T0 = 1e12 - 4e7; // binnen 24 u vóór de nep-now (1e12)
function walkLine(points, { v = 1.3, stepS = 5, t0 = T0, stops = [] } = {}) {
  const { pts, cum } = routeIndex(points);
  const posAt = (d) => { let i = cum.findIndex((c) => c >= d); if (i <= 0) return pts[i < 0 ? pts.length - 1 : 0];
    return lerp(pts[i - 1], pts[i], (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)); };
  const out = []; let d = 0, t = t0; const todo = stops.map((s) => ({ ...s }));
  while (d <= cum.at(-1)) {
    out.push({ ...posAt(d), accuracy: 5, ts: t });
    t += stepS * 1000;
    const st = todo.find((s) => d >= s.atM && s.s > 0);
    if (st) st.s -= stepS; else d += v * stepS;
  }
  out.push({ ...pts.at(-1), accuracy: 5, ts: t });
  return out;
}
function setupLine(routePts, cps, settings = {}) {
  const { cum } = routeIndex(routePts);
  const s = setup({ route: routePts, routeLengthM: cum.at(-1), cps });
  if (Object.keys(settings).length) s.repo.updateHike(s.hikeId, { settings });
  s.clock.t = 1e12; // alle fixes in het verleden
  return s;
}
const allStatuses = (s, n) => computeProgress(n, s.repo.listHits(s.teamId).map((h) => h.checkpointSeq)).statuses;
const ingestAll = (s, fixes) => { for (let i = 0; i < fixes.length; i += 400) s.tracking.ingest(s.team, fixes.slice(i, i + 400)); };

test('R17: roundabout centroid 20 m off-route is hit when the route passes the ring', () => {
  const route = [M(0, 0), M(1000, 0)];
  const cps = [{ seq: 0, ...M(300, 0), routeDistanceM: 300, source: 'osm-node' },
    { seq: 1, ...M(500, 20), routeDistanceM: 500, source: 'roundabout' },
    { seq: 2, ...M(800, 0), routeDistanceM: 800, source: 'osm-node' }];
  const s = setupLine(route, cps);
  ingestAll(s, walkLine(route));
  assert.deepEqual(allStatuses(s, 3), ['hit', 'hit', 'hit']);
  const plain = setupLine(route, cps.map((c) => ({ ...c, source: 'osm-node' })));
  ingestAll(plain, walkLine(route));
  assert.equal(allStatuses(plain, 3)[1], 'skipped_open'); // zonder rotondestraal niet gehaald
});

test('R17: lollipop — later-passage checkpoint 12–24 m from an earlier passage is not hit early, even after a pause', () => {
  // passage A noordwaarts op e=0; later passage zuidwaarts op e=24 tussen n=240 en n=150
  const route = [M(0, 0), M(300, 0), M(300, 60), M(240, 60), M(240, 24), M(150, 24)];
  const cps = [{ seq: 0, ...M(100, 0), routeDistanceM: 100 }, { seq: 1, ...M(280, 0), routeDistanceM: 280 },
    { seq: 2, ...M(180, 24), routeDistanceM: 516 }];
  const s = setupLine(route, cps);
  const fixes = [];
  let t = T0;
  for (let n = 0; n <= 180; n += 6) { fixes.push({ ...M(n, 0), accuracy: 5, ts: t }); t += 5000; }
  for (let i = 0; i < 80; i++) { fixes.push({ ...M(180, 12), accuracy: 5, ts: t }); t += 5000; } // 400 s pauze, 12 m van cp 2
  s.tracking.ingest(s.team, fixes);
  assert.deepEqual(s.repo.listHits(s.teamId).map((h) => h.checkpointSeq), [0]);
  ingestAll(s, walkLine([M(180, 0), ...route.slice(1)], { t0: t }));
  assert.deepEqual(allStatuses(s, 3), ['hit', 'hit', 'hit']);
});

test('R17: shortcut skipping 2 checkpoints still hits the rejoin checkpoint (skipped_open)', () => {
  const route = [M(0, 0), M(1000, 0), M(1000, 1000)];
  const cps = Array.from({ length: 13 }, (_, k) => { const d = 150 * (k + 1);
    return { seq: k, ...(d <= 1000 ? M(d, 0) : M(1000, d - 1000)), routeDistanceM: d }; });
  const s = setupLine(route, cps);
  const pre = walkLine([M(0, 0), M(800, 0)]);
  const t1 = pre.at(-1).ts + 5000;
  const cut = walkLine([M(800, 0), M(1000, 150)], { t0: t1 });
  const post = walkLine([M(1000, 150), M(1000, 1000)], { t0: cut.at(-1).ts + 5000 });
  ingestAll(s, [...pre, ...cut, ...post.slice(0, 20)]);
  const mid = allStatuses(s, 13);
  assert.deepEqual(mid.slice(0, 8), ['hit', 'hit', 'hit', 'hit', 'hit', 'skipped_open', 'skipped_open', 'hit']);
  ingestAll(s, post.slice(20));
  const end = allStatuses(s, 13);
  assert.equal(end.filter((x) => x === 'hit').length, 11);
  assert.deepEqual(end.slice(5, 7), ['skipped_approved', 'skipped_approved']);
});

test('R17: 800 m shortcut on a sparse route — later checkpoints are still hit', () => {
  const route = [M(0, 0), M(2000, 0), M(2000, 2000)];
  const cps = Array.from({ length: 26 }, (_, k) => { const d = 150 * (k + 1);
    return { seq: k, ...(d <= 2000 ? M(d, 0) : M(2000, d - 2000)), routeDistanceM: d }; });
  const s = setupLine(route, cps);
  const pre = walkLine([M(0, 0), M(1600, 0)]);
  const cut = walkLine([M(1600, 0), M(2000, 400)], { t0: pre.at(-1).ts + 5000 });
  const post = walkLine([M(2000, 400), M(2000, 2000)], { t0: cut.at(-1).ts + 5000 });
  ingestAll(s, [...pre, ...cut, ...post]);
  const st = allStatuses(s, 26);
  assert.deepEqual(st.slice(15), Array(11).fill('hit'));
  assert.deepEqual(st.slice(10, 15), Array(5).fill('skipped_approved'));
});

test('R17: manual hit override re-anchors detection', () => {
  // onnauwkeurige fixes (30 m: wel afstrepen, niet matchen) — P kan het team niet verder helpen
  const run = (override) => {
    const s = straight();
    s.repo.updateHike(s.hikeId, { settings: { lookahead: 1 } });
    if (override) s.repo.setOverride({ teamId: s.teamId, checkpointSeq: 1, status: 'hit', by: 'Anna', at: 9_000_000 });
    s.tracking.ingest(s.team, [fix(at(7.5), 9_200_000, 30), fix(at(8.5), 9_260_000, 30)]);
    return s.repo.listHits(s.teamId).map((h) => h.checkpointSeq);
  };
  assert.deepEqual(run(false), []);
  assert.deepEqual(run(true), [2]);
});

test('R17: demo route (Abcoude) walk with a 300 s stop at cp 20 hits every checkpoint', () => {
  const g = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8'));
  const cps = findJunctions(g.points, JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8')),
    { matchToleranceM: 12, mergeM: 5 });
  const s = setupLine(g.points, cps);
  ingestAll(s, walkLine(g.points, { v: 1.3, stepS: 3, stops: [{ atM: cps[20].routeDistanceM, s: 300 }] }));
  const st = allStatuses(s, cps.length);
  assert.deepEqual(st.map((x, i) => (x === 'hit' ? null : `${i}:${x}`)).filter(Boolean), []);
});

// ---- R17 robuustheid: GPS-ruis, GPS-sprongen, laat aangezette telefoon (demo-route Abcoude) ----
const demo = (() => {
  const g = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8'));
  const cps = findJunctions(g.points, JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8')),
    { matchToleranceM: 12, mergeM: 5 });
  const idx = routeIndex(g.points);
  const posAt = (d) => { const { pts, cum } = idx; const i = cum.findIndex((c) => c >= d);
    if (i < 0) return pts.at(-1); if (i === 0) return pts[0];
    return lerp(pts[i - 1], pts[i], (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)); };
  return { pts: g.points, cps, L: idx.cum.at(-1), posAt };
})();
const prng = (seed) => { let x = seed; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const offM = (p, n, e) => ({ lat: p.lat + n / 111195, lon: p.lon + e / (111195 * Math.cos(p.lat * Math.PI / 180)) });
function demoPlan({ sigma = 0, seed = 1, from = 0, v = 1.3, stepS = 4 } = {}) {
  const r = prng(seed); const out = []; let t = T0;
  for (let d = from; d <= demo.L; d += v * stepS, t += stepS * 1000) {
    out.push({ trueD: d, fix: { ...offM(demo.posAt(d), sigma * gauss(r), sigma * gauss(r)), accuracy: 5, ts: t } });
  }
  return out;
}
function demoRun(plan) {
  const s = setupLine(demo.pts, demo.cps);
  ingestAll(s, plan.map((x) => x.fix));
  const trueAt = new Map(plan.map((x) => [x.fix.ts, x.trueD]));
  const hits = s.repo.listHits(s.teamId);
  const mistimed = hits.filter((h) => Math.abs(trueAt.get(h.at) - demo.cps[h.checkpointSeq].routeDistanceM) > 45)
    .map((h) => `cp${h.checkpointSeq}`);
  const st = computeProgress(demo.cps.length, [...hits].sort((a, b) => a.at - b.at || a.id - b.id).map((h) => h.checkpointSeq)).statuses;
  return { st, mistimed, notHit: st.map((x, i) => (x === 'hit' ? null : i)).filter((x) => x != null) };
}

test('R17: demo route with GPS noise σ 5 m (4 seeds) — no mistimed hits, no skipped checkpoints', () => {
  for (const seed of [1, 5, 9, 10]) {
    const r = demoRun(demoPlan({ sigma: 5, seed }));
    assert.deepEqual([seed, r.mistimed, r.notHit], [seed, [], []]);
  }
});

test('R17: loop start — first 400 m of the demo route (route curls back within 24 m) hit in order under noise', () => {
  const r = demoRun(demoPlan({ sigma: 5, seed: 3 }));
  const early = demo.cps.filter((c) => c.routeDistanceM < 400).map((c) => c.seq);
  assert.ok(early.length > 3);
  assert.deepEqual(early.map((k) => r.st[k]), early.map(() => 'hit'));
  assert.deepEqual(r.mistimed, []);
});

test('R17: a single 60 m GPS jump onto a later route section causes no early hits', () => {
  const spots = [];
  for (let d = 50; d < demo.L - 50; d += 10) {
    for (let d2 = d + 150; d2 < demo.L; d2 += 5) {
      const x = haversineM(demo.posAt(d), demo.posAt(d2));
      if (x > 50 && x < 70) { spots.push([d, d2]); d += 300; break; }
    }
  }
  assert.ok(spots.length >= 6);
  for (const [d, d2] of spots) {
    const plan = demoPlan();
    const i = plan.findIndex((x) => x.trueD >= d);
    plan[i] = { trueD: d, fix: { ...demo.posAt(d2), accuracy: 10, ts: plan[i].fix.ts } };
    const r = demoRun(plan);
    assert.deepEqual([d, d2, r.mistimed, r.notHit], [d, d2, [], []]);
  }
});

test('R17: phone switched on 600 m into the route — later checkpoints are hit on time', () => {
  const r = demoRun(demoPlan({ from: 600 }));
  assert.deepEqual(r.mistimed, []);
  const after = demo.cps.filter((c) => c.routeDistanceM > 640).map((c) => c.seq);
  assert.deepEqual(after.map((k) => r.st[k]).filter((x) => x !== 'hit'), []);
});

// Uitbreiding Taak 1: startRadiusM los van radiusM + terugval-start bij eerste checkpoint-hit.
const offset = (p, dLatM) => ({ lat: p.lat + dLatM / 111_195, lon: p.lon });

test('auto-start met startRadiusM: patrouille wacht 20 m van de start (radiusM 10) en loopt weg → start', () => {
  const s = straight();
  s.repo.updateHike(s.hikeId, { settings: { radiusM: 10 } });
  assert.equal(s.repo.getHike(s.hikeId).settings.startRadiusM, 30);
  s.tracking.ingest(s.team, [fix(offset(at(0), -20), 9_000_000), fix(offset(at(0), -20), 9_010_000),
    fix(offset(at(0), 40), 9_040_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'running');
  assert.equal(st.startedAt, cross(offset(at(0), -20), 9_010_000, offset(at(0), 40), 9_040_000));
});

test('terugval-start bij eerste checkpoint-hit zonder geraakte startcirkel', () => {
  const s = straight();
  s.repo.updateHike(s.hikeId, { settings: { startRadiusM: 10 } });
  // Wacht 15 m van de start (binnen 2×10 m, buiten 10 m), dan een fix op 50 m (buiten 2×), dan naar cp 0.
  s.tracking.ingest(s.team, [fix(offset(at(0), -15), 9_000_000), fix(offset(at(0), -15), 9_020_000),
    fix(offset(at(0), 50), 9_060_000), fix(at(1), 9_100_000), fix(at(2), 9_160_000)]);
  // De fix op 50 m verlaat geen 10 m-cirkel vanuit een fix erbinnen, dus geen gewone auto-start.
  const ev = s.repo.listClockEvents(s.teamId);
  assert.equal(ev.length, 1); assert.equal(ev[0].type, 'start'); assert.equal(ev[0].by, 'auto');
  assert.equal(ev[0].at, 9_020_000);
  assert.deepEqual(statuses(s)[0], 'hit');
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action === 'clock.start');
  assert.equal(log.length, 1); assert.equal(log[0].detail.fallback, true); assert.equal(log[0].detail.at, 9_020_000);
});

test('terugval-start zonder fix bij de start → start op hit-ts', () => {
  const s = straight();
  // Telefoon gaat pas 150 m na de start aan.
  s.tracking.ingest(s.team, [fix(offset(at(0), 150), 9_000_000), fix(at(2), 9_060_000), fix(at(3), 9_120_000)]);
  const hit = s.repo.listHits(s.teamId).find((h) => h.checkpointSeq === 0);
  assert.ok(hit);
  const st = clockOf(s);
  assert.equal(st.status, 'running'); assert.equal(st.startedAt, hit.at);
  assert.equal(s.repo.listClockEvents(s.teamId)[0].by, 'auto');
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action === 'clock.start');
  assert.equal(log.length, 1); assert.equal(log[0].detail.fallback, true);
});

test('hit op checkpoint binnen de startcirkel start de klok niet; pas bij verlaten van de cirkel', () => {
  const s = setup({ route: [at(0), at(10)], routeLengthM: 1112,
    cps: [{ seq: 0, ...offset(at(0), 20), routeDistanceM: 20 }, ...[2, 5, 8].map((i, k) => ({ seq: k + 1, ...at(i), routeDistanceM: i * 111.2 }))] });
  s.tracking.ingest(s.team, [fix(offset(at(0), 18), 9_000_000), fix(offset(at(0), 20), 9_060_000), fix(offset(at(0), 22), 9_120_000)]);
  assert.ok(s.repo.listHits(s.teamId).some((h) => h.checkpointSeq === 0));
  assert.equal(clockOf(s).status, 'not_started');
  s.tracking.ingest(s.team, [fix(offset(at(0), 45), 9_180_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'running');
  assert.equal(st.startedAt, cross(offset(at(0), 22), 9_120_000, offset(at(0), 45), 9_180_000));
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action === 'clock.start');
  assert.equal(log.length, 1); assert.equal(log[0].detail.fallback, undefined);
});

test('klokstart na fixgat: geïnterpoleerd passeren van de startcirkel, niet de fix erbuiten', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(offset(at(0), 20), 9_000_000), fix(offset(at(0), 244), 9_300_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'running');
  // 20 m -> 244 m in 300 s: rand (30 m) na 10/224 × 300 s ≈ 13 s.
  assert.equal(st.startedAt, cross(offset(at(0), 20), 9_000_000, offset(at(0), 244), 9_300_000));
  assert.ok(st.startedAt > 9_010_000 && st.startedAt < 9_020_000);
});

test('Uitbreiding Taak 8 privacy: contactgegevens niet in export.csv, track.gpx of team-socketevents', () => withServer(
  async ({ base, post, leiding, team, hikeId, teamId, sockets }) => {
    const SECRETS = ['Piet', '611111111', 'Anna', '612345678'];
    const ts = await new Promise((resolve, reject) => {
      const s = ioc(base, { auth: { token: team }, transports: ['websocket'], reconnection: false });
      sockets.push(s); s.on('connect', () => resolve(s)); s.on('connect_error', reject);
    });
    const events = []; ts.onAny((evt, ...args) => events.push([evt, args]));
    await new Promise((r) => setTimeout(r, 50));
    const calls = [
      await post('/api/locations', { fixes: [fix(at(0), 9_000_000), fix(at(1), 9_010_000), fix(at(5), 9_020_000)] }, team),
      await post('/api/locations', { fixes: [fix(at(5), 9_030_000)] }, leiding),
      await post(`/api/teams/${teamId}/clock`, { action: 'pause' }, leiding),
      await post(`/api/teams/${teamId}/corrections`, { deltaSeconds: 60, reason: 'x' }, leiding),
    ];
    assert.deepEqual(calls.map((c) => c.status), [200, 200, 200, 200]);
    await new Promise((r) => setTimeout(r, 100));
    const names = events.map(([e]) => e);
    assert.ok(names.filter((e) => e === 'clock').length >= 3, `team-socket kreeg clock-events: ${names}`);
    const dump = JSON.stringify(events);
    const get = (p) => fetch(base + p, { headers: { authorization: `Bearer ${leiding}` } });
    const csv = await get(`/api/hikes/${hikeId}/export.csv`);
    const gpx = await get(`/api/teams/${teamId}/track.gpx`);
    assert.equal(csv.status, 200); assert.equal(gpx.status, 200);
    const csvText = await csv.text(); const gpxText = await gpx.text();
    assert.match(gpxText, /<trkpt/);
    for (const s of SECRETS) {
      assert.ok(!dump.includes(s), `socket: ${s}`);
      assert.ok(!csvText.includes(s), `csv: ${s}`);
      assert.ok(!gpxText.includes(s), `gpx: ${s}`);
    }
  }));

test('Uitbreiding Taak 9: leiding-location bevat phone; contact-event alleen naar leiding, niet naar team-room', () => withServer(
  async ({ base, post, leiding, team, teamId, sockets }) => {
    const connect = (token) => new Promise((resolve, reject) => {
      const s = ioc(base, { auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(s); s.on('connect', () => resolve(s)); s.on('connect_error', reject);
    });
    const ls = await connect(leiding); const ts = await connect(team);
    const teamEvents = []; ts.onAny((evt, ...args) => teamEvents.push([evt, args]));
    await new Promise((r) => setTimeout(r, 50));
    const gotLoc = new Promise((r) => ls.on('location', r));
    await post('/api/locations', { fixes: [fix(at(0), 9_000_000)] }, leiding);
    const loc = await gotLoc;
    assert.equal(loc.kind, 'leiding'); assert.equal(loc.phone, '+31612345678');
    const contacts = [];
    ls.on('contact', (m) => contacts.push(m));
    await post('/api/auth/team', { code: 'ABCDEF', name: 'Kees', phone: '0622222222' });
    await post('/api/auth/leiding', { code: 'L', name: 'Bert', phone: '0633333333' });
    await post('/api/auth/contact', { name: 'Piet', phone: '0644444444' }, team);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(contacts.length, 3);
    assert.equal(contacts[0].kind, 'team'); assert.equal(contacts[0].teamId, teamId);
    assert.deepEqual(contacts[0].contacts.map((c) => c.name).sort(), ['Kees', 'Piet']);
    assert.deepEqual(contacts[1], { kind: 'leiding', name: 'Bert', contacts: [{ name: 'Bert', phone: '+31633333333' }] });
    assert.ok(contacts[2].contacts.some((c) => c.phone === '+31644444444'));
    const dump = JSON.stringify(teamEvents);
    for (const s of ['Kees', 'Bert', '622222222', '633333333', '644444444', '612345678']) assert.ok(!dump.includes(s), `team-socket: ${s}`);
  }));

test('Uitbreiding Taak 14: gelopen afstand naar de hike-room, hoogstens eens per 25 s per team', () => {
  const s = straight();
  const dist = () => s.realtime.emits.filter((e) => e.name === 'distance').map((e) => e.args);
  s.clock.t = 9_000_000;
  s.tracking.ingest(s.team, [fix(at(0), 8_940_000), fix(at(1), 9_000_000)]);
  assert.equal(dist().length, 1);
  assert.equal(dist()[0][0], s.hikeId);
  assert.equal(dist()[0][1].teamId, s.teamId);
  assert.equal(dist()[0][1].distanceM, s.tracking.distanceOf(s.repo.getTeam(s.teamId), s.repo.getHike(s.hikeId), s.clock.t));
  s.clock.t = 9_020_000;
  s.tracking.ingest(s.team, [fix(at(2), 9_020_000)]);
  assert.equal(dist().length, 1); // binnen 25 s: niet opnieuw
  s.clock.t = 9_025_000; // precies 25 s na de vorige push
  s.tracking.ingest(s.team, [fix(at(2.2), 9_025_000)]);
  assert.equal(dist().length, 2);
  assert.ok(dist()[1][1].distanceM > dist()[0][1].distanceM);
});

test('Uitbreiding Taak 16: distance-push en distanceInfo met wegennet = weg, zonder = gps (Taak 14)', () => {
  const s = straight();
  s.clock.t = 9_000_000;
  const fixes = Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_880_000 + i * 3000));
  s.tracking.ingest(s.team, fixes);
  const team = s.repo.getTeam(s.teamId), hike = s.repo.getHike(s.hikeId);
  const gps = s.tracking.distanceInfo(team, hike, s.clock.t);
  assert.equal(gps.distanceSource, 'gps');
  assert.equal(gps.distanceM, teamDistanceM(s.repo.listFixes({ hikeId: s.hikeId, teamId: s.teamId }), s.repo.listClockEvents(s.teamId), hike.settings, s.clock.t));
  const ev = s.realtime.emits.find((e) => e.name === 'distance');
  assert.equal(ev.args[1].distanceSource, 'gps');
  // Met wegennet (rechte weg onder de route).
  const nodes = Array.from({ length: 12 }, (_, i) => [52.3 + i * 0.001, LON]);
  const graph = { nodes, edges: nodes.slice(1).map((_, i) => [i, i + 1, 111.2]) };
  let ensured = 0;
  const withGraph = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t,
    walkGraph: { get: () => graph, ensure: async () => { ensured++; return graph; } } });
  const weg = withGraph.distanceInfo(team, hike, s.clock.t);
  assert.equal(weg.distanceSource, 'weg');
  assert.ok(Math.abs(weg.distanceM - gps.distanceM) <= 12, `${weg.distanceM} vs ${gps.distanceM}`);
  assert.equal(ensured, 0);
  // Wegennet (nog) niet beschikbaar: gps, en ophalen wordt aangezet.
  const noGraph = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t,
    walkGraph: { get: () => null, ensure: async () => { ensured++; return null; } } });
  assert.deepEqual(noGraph.distanceInfo(team, hike, s.clock.t), gps);
  assert.equal(ensured, 1);
  // Overpass faalt (ensure verwerpt): geen fout, gps.
  const failing = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t,
    walkGraph: { get: () => null, ensure: async () => { throw new Error('Kaartdata (Overpass) niet bereikbaar'); } } });
  assert.deepEqual(failing.distanceInfo(team, hike, s.clock.t), gps);
});

test('Ronde 2 Taak 15: afstandOverWeg uit → GPS-afstand, geen matching en geen ophalen van het wegennet', () => {
  const s = straight();
  s.clock.t = 9_000_000;
  const fixes = Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_880_000 + i * 3000));
  s.tracking.ingest(s.team, fixes);
  s.repo.updateHike(s.hikeId, { settings: { afstandOverWeg: false } });
  const team = s.repo.getTeam(s.teamId), hike = s.repo.getHike(s.hikeId);
  const nodes = Array.from({ length: 12 }, (_, i) => [52.3 + i * 0.001, LON]);
  const graph = { nodes, edges: nodes.slice(1).map((_, i) => [i, i + 1, 111.2]) };
  let ensured = 0;
  const tr = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t,
    walkGraph: { get: () => graph, ensure: async () => { ensured++; return graph; } } });
  const m = tr.matchedOf(team, hike, s.clock.t);
  assert.equal(m.match, null);
  assert.equal(m.distance.distanceSource, 'gps');
  assert.equal(m.distance.distanceM, teamDistanceM(s.repo.listFixes({ hikeId: s.hikeId, teamId: s.teamId }), s.repo.listClockEvents(s.teamId), hike.settings, s.clock.t));
  assert.equal(ensured, 0);
  // Weer aan → over de weg.
  s.repo.updateHike(s.hikeId, { settings: { afstandOverWeg: true } });
  assert.equal(tr.distanceInfo(team, s.repo.getHike(s.hikeId), s.clock.t).distanceSource, 'weg');
});

test('Uitbreiding Taak 16: matchedOf cachet de hele matching; /live (maxAgeMs) hergebruikt ≤ 25 s bij alleen nieuwe fixes', () => {
  const s = straight();
  const nodes = Array.from({ length: 12 }, (_, i) => [52.3 + i * 0.001, LON]);
  const graph = { nodes, edges: nodes.slice(1).map((_, i) => [i, i + 1, 111.2]) };
  const tr = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t, walkGraph: { get: () => graph, ensure: async () => graph } });
  const team = () => s.repo.getTeam(s.teamId), hike = () => s.repo.getHike(s.hikeId);
  s.clock.t = 9_000_000;
  tr.ingest(s.team, Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_880_000 + i * 3000)));
  const a = tr.matchedOf(team(), hike(), s.clock.t);
  assert.ok(a.match.path.length >= 2 && a.distance.distanceSource === 'weg');
  assert.equal(tr.matchedOf(team(), hike(), s.clock.t), a); // zelfde fixes → zelfde (gecachete) uitkomst
  s.clock.t = 9_010_000;
  tr.ingest(s.team, Array.from({ length: 10 }, (_, i) => fix({ lat: 52.3 + (120 + i * 3) / 111_195, lon: LON }, 9_001_000 + i * 1000)));
  assert.equal(tr.distanceInfo(team(), hike(), s.clock.t, { maxAgeMs: 25_000 }), a.distance); // /live: < 25 s oud
  const exact = tr.distanceInfo(team(), hike(), s.clock.t);
  assert.ok(exact.distanceM > a.distance.distanceM, `${exact.distanceM} > ${a.distance.distanceM}`);
});

test('Uitbreiding Taak 16: klokactie of binnenkomend wegennet binnen maxAgeMs → opnieuw rekenen', () => {
  const s = straight();
  const nodes = Array.from({ length: 12 }, (_, i) => [52.3 + i * 0.001, LON]);
  const graph = { nodes, edges: nodes.slice(1).map((_, i) => [i, i + 1, 111.2]) };
  let g = null;
  const tr = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t, walkGraph: { get: () => g, ensure: async () => g } });
  const team = () => s.repo.getTeam(s.teamId), hike = () => s.repo.getHike(s.hikeId);
  s.clock.t = 9_000_000;
  tr.ingest(s.team, Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_880_000 + i * 3000)));
  const live = (t) => tr.distanceInfo(team(), hike(), t, { maxAgeMs: 25_000 });
  assert.equal(live(9_000_000).distanceSource, 'gps');
  g = graph; // wegennet komt binnen
  const a = live(9_001_000);
  assert.equal(a.distanceSource, 'weg');
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 8_970_000 }); // klokactie verandert het venster
  const b = live(9_002_000);
  assert.notEqual(b, a);
  assert.ok(b.distanceM < a.distanceM, `${b.distanceM} < ${a.distanceM}`);
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'resume', at: 9_002_500 }); // stop ongedaan / hervat
  const c = live(9_003_000);
  assert.notEqual(c, b);
  assert.equal(c.distanceM, tr.distanceInfo(team(), hike(), 9_003_000).distanceM);
});

test('Eindreview: plausibiliteit over de weg — stuk buiten het wegennet → gps', () => {
  const s = straight();
  const nodes = Array.from({ length: 12 }, (_, i) => [52.3 + i * 0.001, LON]);
  const graph = { nodes, edges: nodes.slice(1).map((_, i) => [i, i + 1, 111.2]) };
  const tr = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t, walkGraph: { get: () => graph, ensure: async () => graph } });
  const team = () => s.repo.getTeam(s.teamId), hike = () => s.repo.getHike(s.hikeId);
  s.clock.t = 9_000_000;
  // 40 fixes langs de weg, daarna 40 fixes dwars door terrein (oostwaarts, ver van de weg).
  const onRoad = Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_700_000 + i * 3000));
  const offRoad = Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + 117 / 111_195, lon: LON + ((i + 1) * 3) / 68_000 }, 8_820_000 + i * 3000));
  tr.ingest(s.team, [...onRoad, ...offRoad]);
  const r = tr.matchedOf(team(), hike(), s.clock.t);
  assert.equal(r.distance.distanceSource, 'gps');
  assert.equal(r.match, null);
  assert.equal(r.distance.distanceM, teamDistanceM(s.repo.listFixes({ hikeId: s.hikeId, teamId: s.teamId }), s.repo.listClockEvents(s.teamId), hike().settings, s.clock.t));
});

test('Ronde 2 Taak 16: /live (maxAgeMs) hergebruikt ook de GPS-afstand ≤ 25 s zonder alle fixes te lezen; klokactie rekent opnieuw', () => {
  const s = straight();
  const tr = createTracking({ repo: s.repo, realtime: s.realtime, now: () => s.clock.t });
  const team = () => s.repo.getTeam(s.teamId), hike = () => s.repo.getHike(s.hikeId);
  s.repo.updateHike(s.hikeId, { settings: { afstandOverWeg: false } });
  s.clock.t = 9_000_000;
  tr.ingest(s.team, Array.from({ length: 40 }, (_, i) => fix({ lat: 52.3 + (i * 3) / 111_195, lon: LON }, 8_880_000 + i * 3000)));
  const live = (t) => tr.distanceInfo(team(), hike(), t, { maxAgeMs: 25_000 });
  const a = live(9_000_000);
  assert.equal(a.distanceSource, 'gps');
  tr.ingest(s.team, Array.from({ length: 10 }, (_, i) => fix({ lat: 52.3 + (120 + i * 3) / 111_195, lon: LON }, 9_001_000 + i * 1000)));
  let gelezen = 0; const orig = s.repo.listFixes;
  s.repo.listFixes = (q) => { gelezen++; return orig(q); };
  assert.equal(live(9_010_000), a); // < 25 s oud: zelfde uitkomst, geen fixes gelezen
  assert.equal(gelezen, 0);
  const b = live(9_026_000); // ouder dan 25 s: exact
  assert.ok(b.distanceM > a.distanceM);
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 9_026_500 });
  assert.notEqual(live(9_027_000), b); // klokactie: direct opnieuw
  s.repo.listFixes = orig;
  // Zonder maxAgeMs (archief, push) altijd exact.
  assert.equal(tr.distanceInfo(team(), hike(), 9_027_000).distanceM, live(9_027_000).distanceM);
});

// Ronde 3 Taak 9 (G11, L9): na een stop door leiding geen afstrepen, geen auto-start/-finish meer; Hervat zet het terug.
test('Ronde 3 Taak 9: na een stop door leiding geen checkpoints, start of finish meer; na Hervat weer wel', () => {
  const s = straight();
  s.tracking.ingest(s.team, walk(0, 3, 9_000_000)); // start + cp0 (i=2)
  assert.deepEqual(statuses(s), ['hit', 'pending', 'pending']);
  assert.equal(clockOf(s).status, 'running');
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 9_200_000, by: 'Anna' });
  const nClock = s.repo.listClockEvents(s.teamId).length;
  s.tracking.ingest(s.team, walk(4, 10, 9_300_000)); // langs cp1, cp2 tot in de finishcirkel
  assert.deepEqual(statuses(s), ['hit', 'pending', 'pending']);
  assert.equal(s.repo.listClockEvents(s.teamId).length, nClock, 'geen auto-start of -finish');
  assert.equal(clockOf(s).finishedAt, 9_200_000);
  assert.equal(s.repo.listFixes({ hikeId: s.hikeId, teamId: s.teamId }).length, 11, 'fixes worden wel bewaard');
});

test('Ronde 3 Taak 9: na Hervat werkt afstrepen en automatische finish weer', () => {
  const s = straight();
  s.tracking.ingest(s.team, walk(0, 4, 9_000_000));
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 9_250_000, by: 'Anna' });
  s.tracking.ingest(s.team, [fix(at(4), 9_300_000), fix(at(4), 9_400_000)]); // blijft staan
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'resume', at: 9_500_000, by: 'Anna' });
  s.tracking.ingest(s.team, walk(5, 10, 9_510_000));
  assert.deepEqual(statuses(s), ['hit', 'hit', 'hit']);
  assert.equal(clockOf(s).status, 'finished');
  assert.ok(clockOf(s).finishedAt > 9_510_000);
});

test('Ronde 3 Taak 9: fixes van vóór de stop (wachtrij) strepen nog af', () => {
  const s = straight();
  s.tracking.ingest(s.team, walk(0, 1, 9_000_000));
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 9_200_000, by: 'Anna' });
  s.tracking.ingest(s.team, walk(2, 6, 9_120_000)); // i=2 op 9_120_000 (vóór stop), i=5 op 9_300_000 (na stop)
  assert.deepEqual(statuses(s), ['hit', 'pending', 'pending']);
});

test('Ronde 3 Taak 9: na een automatische finish (by = auto) blokkeert de regel niets; na een handstop wel', () => {
  for (const by of ['auto', 'Anna']) {
    const s = straight();
    s.repo.insertClockEvent({ teamId: s.teamId, type: 'start', at: 8_000_000, by: 'auto' });
    s.repo.insertClockEvent({ teamId: s.teamId, type: 'stop', at: 8_500_000, by });
    s.tracking.ingest(s.team, walk(0, 10, 9_000_000));
    // Zoals vóór deze taak: na een automatische finish strepen latere fixes nog af (geen nieuwe klokevents).
    assert.deepEqual(statuses(s), by === 'auto' ? ['hit', 'hit', 'hit'] : ['pending', 'pending', 'pending'], by);
    assert.equal(s.repo.listClockEvents(s.teamId).length, 2, by);
  }
});

test('Ronde 3 Taak 9: "Stop alle" (timingService.hikeClock) stopt afstrepen; ongedaan maken zet het terug', async () => {
  const { createTimingService } = await import('../server/services/timingService.js');
  const s = straight();
  const timing = createTimingService({ repo: s.repo, realtime: s.realtime, tracking: s.tracking, now: () => s.clock.t });
  s.clock.t = 9_200_000;
  s.tracking.ingest(s.team, walk(0, 3, 9_000_000)); // start + cp0
  s.clock.t = 9_250_000;
  assert.deepEqual(timing.hikeClock(s.hikeId, 'stop', 'Anna').applied, [s.teamId]);
  s.clock.t = 9_500_000;
  s.tracking.ingest(s.team, walk(4, 6, 9_300_000)); // langs cp1 tijdens de stop
  assert.deepEqual(statuses(s), ['hit', 'pending', 'pending']);
  s.clock.t = 9_600_000;
  timing.hikeClock(s.hikeId, 'undo_stop', 'Anna');
  s.clock.t = 9_900_000;
  s.tracking.ingest(s.team, walk(7, 10, 9_610_000));
  assert.equal(statuses(s)[2], 'hit', 'na ongedaan maken weer afstrepen');
  assert.equal(statuses(s)[1], 'skipped_open', 'cp1 tijdens de stop gepasseerd wordt niet alsnog afgestreept (DECISIONS)');
});

// Ronde 5 Taak 5 (P8): ruimere straal (+10 m) bij hoog risico; radiusM 15, checkpoint 22 m naast de route.
test('risicoStraal: fix op 22 m van een hoog-checkpoint telt alleen met risicoStraal aan; midden nooit', () => {
  const naast = { lat: at(5).lat, lon: LON + 22 / (111195 * Math.cos((at(5).lat * Math.PI) / 180)) };
  const geval = (risico, risicoStraal) => {
    const s = setup({ route: [at(0), at(10)], routeLengthM: 1112, cps: [{ seq: 0, ...naast, routeDistanceM: 556 }] });
    const [cp] = s.repo.listCheckpoints(s.hikeId);
    s.repo.updateCheckpoint(cp.id, { risico });
    const h = s.repo.getHike(s.hikeId);
    s.repo.updateHike(s.hikeId, { settings: { ...h.settings, radiusM: 15, risicoStraal } });
    s.tracking.ingest(s.team, walk(0, 10, 9_000_000));
    return s.repo.listHits(s.teamId).map((x) => x.checkpointSeq);
  };
  assert.deepEqual(geval('hoog', true), [0]);
  assert.deepEqual(geval('hoog', false), []);
  assert.deepEqual(geval('midden', true), []);
  assert.deepEqual(geval(null, true), []);
});
