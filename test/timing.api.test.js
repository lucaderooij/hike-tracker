import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const emits = [];
  const rt = app.locals.deps.realtime;
  for (const k of ['emitClock', 'emitProgress']) {
    const orig = rt[k];
    rt[k] = (...a) => { emits.push({ name: k, args: a }); return orig(...a); };
  }
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna' }) })).json();
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  const hikeId = repo.createHike({ name: 'T' });
  repo.replaceCheckpoints(hikeId, [0, 1, 2].map((seq) => ({ seq, lat: 52 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
  const t1 = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const t2 = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  try { await fn({ base, call, repo, clock, emits, hikeId, t1, t2 }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
const actions = (repo, hikeId) => repo.listLog(hikeId);

test('requires leiding', () => withServer(async ({ base }) => {
  assert.equal((await fetch(base + '/api/teams/1/clock', { method: 'POST' })).status, 401);
  assert.equal((await fetch(base + '/api/corrections/1', { method: 'DELETE' })).status, 401);
}));

test('team clock: start/pause/resume/stop + 409s + emit + log', () => withServer(async ({ call, repo, clock, emits, hikeId, t1 }) => {
  const na = await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
  assert.equal(na.status, 409); assert.equal(na.body.error, 'Hike is niet actief');
  repo.setHikeStatus(hikeId, 'active');
  const p = await call('POST', `/api/teams/${t1}/clock`, { action: 'pause' });
  assert.equal(p.status, 409); assert.equal(p.body.error, 'Klok is nog niet gestart');
  assert.equal((await call('POST', `/api/teams/${t1}/clock`, { action: 'x' })).status, 400);
  assert.equal((await call('POST', '/api/teams/999/clock', { action: 'start' })).status, 404);
  const s = await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
  assert.equal(s.status, 200); assert.equal(s.body.clock.status, 'running');
  clock.t += 60_000;
  assert.equal((await call('POST', `/api/teams/${t1}/clock`, { action: 'pause' })).body.clock.status, 'paused');
  assert.equal((await call('POST', `/api/teams/${t1}/clock`, { action: 'resume' })).body.clock.status, 'running');
  const st = await call('POST', `/api/teams/${t1}/clock`, { action: 'stop' });
  assert.equal(st.body.clock.status, 'finished'); assert.equal(st.body.clock.elapsedMs, 60_000);
  const ce = emits.filter((e) => e.name === 'emitClock');
  assert.equal(ce.length, 4);
  assert.deepEqual(ce.at(-1).args.slice(0, 2), [hikeId, t1]);
  assert.equal(ce.at(-1).args[2].totalMs, undefined); // geen correcties naar de team-room
  assert.equal(ce.at(-1).args[2].corrections, undefined);
  assert.ok(repo.listClockEvents(t1).every((e) => e.by === 'Anna'));
  const log = actions(repo, hikeId).filter((l) => l.action === 'clock.stop');
  assert.equal(log.length, 1); assert.equal(log[0].actor, 'Anna');
}));

test('hike clock: start-all skips started teams; pause-all/resume-all', () => withServer(async ({ call, repo, hikeId, t1, t2 }) => {
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
  const r = await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' });
  assert.equal(r.status, 200); assert.deepEqual(r.body.applied, [t2]);
  assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'pause' })).body.applied, [t1, t2]);
  assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'resume' })).body.applied, [t1, t2]);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'stop' })).status, 400);
  assert.ok(actions(repo, hikeId).some((l) => l.action === 'clock.all.start' && l.actor === 'Anna'));
}));

test('corrections: validation, finished allowed, totalMs, delete', () => withServer(async ({ call, repo, clock, hikeId, t1 }) => {
  const c0 = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 60, reason: 'x' });
  assert.equal(c0.status, 409); assert.equal(c0.body.error, 'Correcties kunnen pas als de hike actief is');
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
  clock.t += 600_000;
  await call('POST', `/api/teams/${t1}/clock`, { action: 'stop' });
  const nr = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 60, reason: '  ' });
  assert.equal(nr.status, 400); assert.equal(nr.body.error, 'Reden is verplicht');
  for (const d of [0, 'a', 90_000, null]) {
    const r = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: d, reason: 'x' });
    assert.equal(r.status, 400); assert.equal(r.body.error, 'Correctie moet een tijd hebben');
  }
  repo.setHikeStatus(hikeId, 'finished');
  const c = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: -120, reason: ' Verkeerde afslag ' });
  assert.equal(c.status, 200);
  const live = (await call('GET', `/api/hikes/${hikeId}/live`)).body.teams.find((t) => t.id === t1);
  assert.equal(live.totalMs, 480_000);
  assert.equal(live.corrections[0].reason, 'Verkeerde afslag');
  assert.equal(live.corrections[0].by, 'Anna');
  assert.equal((await call('DELETE', `/api/corrections/${c.body.id}`)).status, 200);
  assert.equal((await call('DELETE', `/api/corrections/${c.body.id}`)).status, 404);
  assert.equal((await call('GET', `/api/hikes/${hikeId}/live`)).body.teams.find((t) => t.id === t1).totalMs, 600_000);
  const log = actions(repo, hikeId);
  for (const a of ['correction.add', 'correction.delete']) assert.ok(log.some((l) => l.action === a && l.actor === 'Anna'), a);
}));

test('overrides: set hit visible in /live, null removes, emits progress', () => withServer(async ({ call, repo, emits, hikeId, t1 }) => {
  assert.equal((await call('PUT', `/api/teams/${t1}/checkpoints/1`, { status: 'hit' })).status, 409);
  repo.setHikeStatus(hikeId, 'active');
  assert.equal((await call('PUT', `/api/teams/${t1}/checkpoints/1`, { status: 'bogus' })).status, 400);
  assert.equal((await call('PUT', `/api/teams/${t1}/checkpoints/9`, { status: 'hit' })).status, 404);
  const r = await call('PUT', `/api/teams/${t1}/checkpoints/1`, { status: 'hit' });
  assert.equal(r.status, 200);
  const st = () => call('GET', `/api/hikes/${hikeId}/live`).then((x) => x.body.teams.find((t) => t.id === t1).statuses);
  assert.equal((await st())[1], 'hit');
  const pe = emits.filter((e) => e.name === 'emitProgress');
  assert.equal(pe.length, 1); assert.equal(pe[0].args[1].teamId, t1); assert.equal(pe[0].args[1].statuses[1], 'hit');
  assert.equal((await call('PUT', `/api/teams/${t1}/checkpoints/1`, { status: null })).status, 200);
  assert.equal((await st())[1], 'pending');
  const log = actions(repo, hikeId).filter((l) => l.action === 'override.set');
  assert.equal(log.length, 2); assert.ok(log.every((l) => l.actor === 'Anna'));
}));
