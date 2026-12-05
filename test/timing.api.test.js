import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { io as ioc } from 'socket.io-client';
import { clockState } from '../server/logic/clock.js';

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const emits = [];
  const rt = app.locals.deps.realtime;
  for (const k of ['emitClock', 'emitProgress', 'emitTotals']) {
    const orig = rt[k];
    rt[k] = (...a) => { emits.push({ name: k, args: a }); return orig(...a); };
  }
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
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
  try { await fn({ base, call, repo, clock, emits, hikeId, t1, t2, leidingToken: login.token }); } finally {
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
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'x' })).status, 400);
  assert.ok(actions(repo, hikeId).some((l) => l.action === 'clock.all.start' && l.actor === 'Anna'));
}));

test('corrections: validation, after team stop, totalMs, delete', () => withServer(async ({ call, repo, clock, hikeId, t1 }) => {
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

test('Hervat direct na auto-stop met toekomstige telefoon-ts zet klok weer op running', () => withServer(async ({ call, repo, clock, hikeId, t1, t2 }) => {
  repo.setHikeStatus(hikeId, 'active');
  repo.insertClockEvent({ teamId: t1, type: 'start', at: clock.t - 100_000, by: 'auto' });
  repo.insertClockEvent({ teamId: t1, type: 'stop', at: clock.t + 30_000, by: 'auto' });
  const r = await call('POST', `/api/teams/${t1}/clock`, { action: 'resume' });
  assert.equal(r.status, 200); assert.equal(r.body.clock.status, 'running');
  assert.ok(repo.listClockEvents(t1).at(-1).at >= clock.t + 30_000);
  repo.insertClockEvent({ teamId: t2, type: 'start', at: clock.t + 20_000, by: 'auto' });
  assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'pause' })).body.applied, [t1, t2]);
  assert.equal(clockState(repo.listClockEvents(t2), clock.t + 60_000).status, 'paused');
}));

test('Hervat na handmatige Stop via API', () => withServer(async ({ call, repo, clock, hikeId, t1 }) => {
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
  clock.t += 10_000;
  assert.equal((await call('POST', `/api/teams/${t1}/clock`, { action: 'stop' })).body.clock.status, 'finished');
  clock.t += 10_000;
  const r = await call('POST', `/api/teams/${t1}/clock`, { action: 'resume' });
  assert.equal(r.body.clock.status, 'running'); assert.equal(r.body.clock.elapsedMs, 20_000);
}));

test('teamtoken krijgt 403 op leidingroutes', () => withServer(async ({ base, repo, hikeId, t1 }) => {
  repo.setHikeStatus(hikeId, 'active');
  const { token } = await (await fetch(base + '/api/auth/team', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'AAAAAA', name: 'Piet', phone: '0611111111' }) })).json();
  const h = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  for (const [m, p, b] of [['POST', `/api/teams/${t1}/clock`, { action: 'start' }], ['POST', `/api/hikes/${hikeId}/clock`, { action: 'start' }],
    ['POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 5, reason: 'x' }], ['DELETE', '/api/corrections/1'],
    ['PUT', `/api/teams/${t1}/checkpoints/0`, { status: 'hit' }]]) {
    assert.equal((await fetch(base + p, { method: m, headers: h, body: b && JSON.stringify(b) })).status, 403, p);
  }
}));

test('totals (correcties) alleen naar leiding-socket, niet naar team-socket', () => withServer(async ({ base, call, repo, emits, hikeId, t1, leidingToken }) => {
  repo.setHikeStatus(hikeId, 'active');
  const { token } = await (await fetch(base + '/api/auth/team', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'AAAAAA', name: 'Piet', phone: '0611111111' }) })).json();
  const conn = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const team = await conn(token), lei = await conn(leidingToken);
  const got = { team: [], lei: [] };
  team.onAny((n, p) => got.team.push([n, p])); lei.onAny((n, p) => got.lei.push([n, p]));
  try {
    await call('POST', `/api/teams/${t1}/clock`, { action: 'start' });
    const c = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 30, reason: 'x' });
    await call('DELETE', `/api/corrections/${c.body.id}`);
    await new Promise((r) => setTimeout(r, 100));
    const tot = got.lei.filter(([n]) => n === 'totals');
    assert.equal(tot.length, 3);
    assert.equal(tot[1][1].totalMs, 30_000); assert.equal(tot[1][1].corrections.length, 1);
    assert.equal(tot[2][1].corrections.length, 0);
    assert.ok(got.team.some(([n]) => n === 'clock'));
    assert.ok(!got.team.some(([n, p]) => n === 'totals' || JSON.stringify(p).includes('corrections') || JSON.stringify(p).includes('totalMs')));
    assert.equal(emits.filter((e) => e.name === 'emitTotals').length, 3);
  } finally { team.close(); lei.close(); }
}));

test('hike clock: resume-all skips finished teams', () => withServer(async ({ call, repo, hikeId, t1, t2 }) => {
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' });
  await call('POST', `/api/teams/${t1}/clock`, { action: 'stop' });
  await call('POST', `/api/teams/${t2}/clock`, { action: 'pause' });
  assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'resume' })).body.applied, [t2]);
  const live = (await call('GET', `/api/hikes/${hikeId}/live`)).body;
  assert.equal(live.teams.find((t) => t.id === t1).clock.status, 'finished');
}));

async function fourTeams({ call, repo, hikeId, t1, t2 }) {
  repo.setHikeStatus(hikeId, 'active');
  const t3 = repo.createTeam({ hikeId, name: 'Blauw', color: 'blauw', code: 'CCCCCC' });
  const t4 = repo.createTeam({ hikeId, name: 'Groen', color: 'groen', code: 'DDDDDD' });
  // t1 not_started, t2 running, t3 paused, t4 finished
  for (const t of [t2, t3, t4]) await call('POST', `/api/teams/${t}/clock`, { action: 'start' });
  await call('POST', `/api/teams/${t3}/clock`, { action: 'pause' });
  await call('POST', `/api/teams/${t4}/clock`, { action: 'stop' });
  return { t3, t4 };
}
const reasons = (body) => Object.fromEntries(body.skipped.map((s) => [s.teamId, s.reason]));

test('alle-acties: alleen geldige toestanden, skipped met reden', async () => {
  for (const [action, want, why] of [
    ['start', [0], { 1: 'al bezig', 2: 'al bezig', 3: 'gefinisht' }],
    ['pause', [1], { 0: 'niet gestart', 2: 'gepauzeerd', 3: 'gefinisht' }],
    ['resume', [2], { 0: 'niet gestart', 1: 'loopt', 3: 'gefinisht' }],
    ['stop', [1, 2], { 0: 'niet gestart', 3: 'gefinisht' }],
  ]) {
    await withServer(async (ctx) => {
      const { t3, t4 } = await fourTeams(ctx);
      const ids = [ctx.t1, ctx.t2, t3, t4];
      const r = await ctx.call('POST', `/api/hikes/${ctx.hikeId}/clock`, { action });
      assert.equal(r.status, 200, action);
      assert.deepEqual(r.body.applied, want.map((i) => ids[i]), action);
      assert.deepEqual(reasons(r.body), Object.fromEntries(Object.entries(why).map(([i, w]) => [ids[i], w])), action);
    });
  }
});

test('stop alle + undo_stop: zelfde teams lopen weer, tussentijd telt mee', () => withServer(async (ctx) => {
  const { call, repo, clock, hikeId, t2 } = ctx;
  const { t3, t4 } = await fourTeams(ctx);
  clock.t += 10_000;
  assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'stop' })).body.applied, [t2, t3]);
  assert.equal((await call('GET', `/api/hikes/${hikeId}/live`)).body.canUndoStop, true);
  clock.t += 5_000;
  const u = await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'undo_stop' });
  assert.equal(u.status, 200); assert.deepEqual(u.body.applied, [t2, t3]);
  assert.deepEqual(reasons(u.body), {});
  assert.deepEqual(u.body.restored, { [t2]: 'running', [t3]: 'paused' });
  const st = (id) => clockState(repo.listClockEvents(id), clock.t);
  assert.equal(st(t2).status, 'running'); assert.equal(st(t2).elapsedMs, 15_000);
  assert.equal(st(t3).status, 'paused'); assert.equal(st(t3).elapsedMs, 0);
  clock.t += 5_000;
  assert.equal(st(t2).elapsedMs, 20_000); assert.equal(st(t3).elapsedMs, 0); assert.equal(st(t4).status, 'finished');
  assert.equal((await call('GET', `/api/hikes/${hikeId}/live`)).body.canUndoStop, false);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'undo_stop' })).status, 409);
  assert.ok(actions(repo, hikeId).some((l) => l.action === 'clock.all.undo_stop'));
}));

test('undo_stop raakt team dat na de stop handmatig hervat en opnieuw gestopt is niet', () => withServer(async ({ call, repo, clock, hikeId, t1, t2 }) => {
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' });
  clock.t += 10_000;
  await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'stop' });
  clock.t += 1_000;
  await call('POST', `/api/teams/${t1}/clock`, { action: 'resume' });
  clock.t += 1_000;
  await call('POST', `/api/teams/${t1}/clock`, { action: 'stop' });
  const before = repo.listClockEvents(t1).length;
  const u = await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'undo_stop' });
  assert.deepEqual(u.body.applied, [t2]);
  assert.deepEqual(reasons(u.body), { [t1]: 'handmatig gewijzigd' });
  assert.equal(repo.listClockEvents(t1).length, before);
  assert.equal(clockState(repo.listClockEvents(t1), clock.t).status, 'finished');
}));

test('undo_stop zonder eerdere stop → 409', () => withServer(async ({ call, repo, hikeId }) => {
  repo.setHikeStatus(hikeId, 'active');
  const r = await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'undo_stop' });
  assert.equal(r.status, 409); assert.match(JSON.stringify(r.body), /Niets om ongedaan te maken/);
  assert.equal((await call('GET', `/api/hikes/${hikeId}/live`)).body.canUndoStop, false);
}));

test('undo_stop na hike afronden → 409', () => withServer(async ({ call, repo, clock, hikeId }) => {
  repo.setHikeStatus(hikeId, 'active');
  await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' });
  clock.t += 10_000;
  await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'stop' });
  assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
  clock.t += 1_000;
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'undo_stop' })).status, 409);
}));

test('correcties en overrides op een afgeronde hike → 409', () => withServer(async ({ call, repo, hikeId, t1 }) => {
  repo.setHikeStatus(hikeId, 'active');
  const c = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 60, reason: 'Straf' });
  assert.equal(c.status, 200);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
  const msg = { error: 'Deze hike is afgerond en kan niet meer worden gewijzigd.' };
  let r = await call('POST', `/api/teams/${t1}/corrections`, { deltaSeconds: 60, reason: 'Straf' });
  assert.equal(r.status, 409); assert.deepEqual(r.body, msg);
  r = await call('DELETE', `/api/corrections/${c.body.id}`);
  assert.equal(r.status, 409); assert.deepEqual(r.body, msg);
  r = await call('PUT', `/api/teams/${t1}/checkpoints/1`, { status: 'skipped_approved' });
  assert.equal(r.status, 409); assert.deepEqual(r.body, msg);
  assert.equal(repo.listCorrections(t1).length, 1);
}));
