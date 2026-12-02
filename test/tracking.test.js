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

// Rechte route noord: 0.001° lat ≈ 111 m. Start (52.300,4.950), finish (52.310,4.950) ≈ 1112 m.
const LON = 4.95;
const at = (i) => ({ lat: 52.3 + i * 0.001, lon: LON });

function fakeRealtime() {
  const emits = [];
  const rec = (name) => (...args) => emits.push({ name, args });
  return { emits, emitLocation: rec('location'), emitProgress: rec('progress'), emitClock: rec('clock'),
    emitAlert: rec('alert'), emitHike: rec('hike') };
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
  assert.equal(st.startedAt, 9_030_000);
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
  const leiding = (await post('/api/auth/leiding', { code: 'L', name: 'Anna' })).body.token;
  const hikeId = repo.createHike({ name: 'Abcoude' });
  repo.setRoute(hikeId, [[52.3, LON], [52.31, LON]], 1112);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...at(5), routeDistanceM: 556 }]);
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'ABCDEF' });
  repo.setHikeStatus(hikeId, 'active');
  const team = (await post('/api/auth/team', { code: 'ABCDEF' })).body.token;
  const sockets = [];
  try { await fn({ base, post, get, repo, clock, leiding, team, hikeId, teamId, sockets }); } finally {
    sockets.forEach((s) => s.close());
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('POST /api/locations accepts team fixes and returns clock; status + live snapshot', () => withServer(
  async ({ post, get, leiding, team, hikeId, teamId }) => {
    const r = await post('/api/locations', { fixes: [fix(at(0), 9_000_000), fix(at(1), 9_010_000)] }, team);
    assert.equal(r.status, 200); assert.equal(r.body.accepted, 2); assert.equal(r.body.clock.status, 'running');
    const st = await get('/api/patrol/status', team);
    assert.equal(st.status, 200);
    assert.deepEqual(Object.keys(st.body).sort(), ['clock', 'hike', 'serverNow', 'team']);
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

// ---- fix round 1 ----
const clockOf = (s) => clockState(s.repo.listClockEvents(s.teamId), s.clock.t);

test('auto-start not missed when an inaccurate fix sits between start circle and outside', () => {
  const s = straight();
  s.tracking.ingest(s.team, [fix(at(0), 9_000_000)]);
  s.tracking.ingest(s.team, [fix(at(1), 9_010_000, 80)]);
  s.tracking.ingest(s.team, [fix(at(2), 9_020_000), fix(at(3), 9_030_000)]);
  const st = clockOf(s);
  assert.equal(st.status, 'running'); assert.equal(st.startedAt, 9_020_000);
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
    ['clock.start', 'auto', { teamId: s.teamId, type: 'start', at: 9_060_000 }],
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
  async ({ base, post, leiding, team, hikeId, sockets }) => {
    assert.equal((await post(`/api/hikes/${hikeId}/finish`, {}, leiding)).status, 200);
    const ls = await new Promise((resolve, reject) => {
      const s = ioc(base, { auth: { token: leiding }, transports: ['websocket'], reconnection: false });
      sockets.push(s); s.on('connect', () => resolve(s)); s.on('connect_error', reject);
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal((await post(`/api/hikes/${hikeId}/reopen`, {}, leiding)).status, 200);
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

test('progress gate speed comes from hike settings (fast simulation)', () => {
  const slow = straight();
  slow.tracking.ingest(slow.team, walk(0, 10, 9_000_000, 10_000)); // ~11 m/s
  assert.equal(slow.repo.listHits(slow.teamId).length, 0);
  const fast = straight();
  fast.repo.updateHike(fast.hikeId, { settings: { maxSpeedMps: 30 } });
  fast.tracking.ingest(fast.team, walk(0, 10, 9_000_000, 10_000));
  assert.deepEqual(statuses(fast), ['hit', 'hit', 'hit']);
});
