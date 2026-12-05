import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createAlertLoop } from '../server/services/alertLoop.js';
import { createTracking } from '../server/services/tracking.js';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const M = 60000, T0 = 1_000_000;

function setup({ active = true } = {}) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'T' });
  repo.replaceCheckpoints(hikeId, [0, 1, 2].map((seq) => ({ seq, lat: 52 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  if (active) repo.setHikeStatus(hikeId, 'active', T0);
  repo.insertClockEvent({ teamId, type: 'start', at: T0 });
  const clock = { t: T0 };
  const emits = [];
  const realtime = { emitAlert: (h, a) => emits.push({ h, a }) };
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const mk = () => createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  return { repo, tracking, hikeId, teamId, clock, emits, mk, at: (min) => { clock.t = T0 + min * M; } };
}

test('5:00 een alert, 5:01 geen, herstart 5:02 geen, 10:00 n=2', () => {
  const s = setup(); const loop = s.mk();
  s.at(4.9); loop.tick(); assert.equal(s.emits.length, 0);
  s.at(5); loop.tick();
  assert.equal(s.emits.length, 1);
  const a = s.emits[0].a;
  assert.deepEqual(a, { id: a.id, teamId: s.teamId, teamName: 'Rood', color: 'rood', kind: 'no_checkpoint', minutes: 5, createdAt: T0 + 5 * M });
  assert.equal(s.emits[0].h, s.hikeId);
  s.at(5 + 1 / 60); loop.tick(); assert.equal(s.emits.length, 1);
  const loop2 = s.mk(); s.at(5 + 2 / 60); loop2.tick(); assert.equal(s.emits.length, 1);
  assert.equal(s.repo.listAlerts(s.hikeId).length, 1);
  s.at(10); loop2.tick();
  assert.equal(s.emits.length, 2); assert.equal(s.emits[1].a.minutes, 10);
  assert.equal(s.repo.listAlerts(s.hikeId).at(-1).n, 2);
});

test('sprong n 0 -> 2 (server down) geeft een alert', () => {
  const s = setup(); const loop = s.mk();
  s.at(11); loop.tick(); loop.tick();
  assert.equal(s.emits.length, 1); assert.equal(s.emits[0].a.minutes, 10);
});

test('hit op 6:00 reset referentie: volgende pas op 11:00', () => {
  const s = setup(); const loop = s.mk();
  s.at(5); loop.tick(); assert.equal(s.emits.length, 1);
  s.repo.insertHit({ teamId: s.teamId, checkpointSeq: 0, at: T0 + 6 * M });
  s.at(10); loop.tick(); assert.equal(s.emits.length, 1);
  s.at(10.99); loop.tick(); assert.equal(s.emits.length, 1);
  s.at(11); loop.tick(); assert.equal(s.emits.length, 2);
  assert.equal(s.emits[1].a.minutes, 5);
});

test('pauze stelt melding uit; tijdens pauze geen melding', () => {
  const s = setup(); const loop = s.mk();
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'pause', at: T0 + 3 * M });
  s.at(20); loop.tick(); assert.equal(s.emits.length, 0);
  s.repo.insertClockEvent({ teamId: s.teamId, type: 'resume', at: T0 + 20 * M });
  s.at(21.9); loop.tick(); assert.equal(s.emits.length, 0);
  s.at(22); loop.tick(); assert.equal(s.emits.length, 1);
});

test('geen actieve hike -> niets; laatste checkpoint gehaald -> niets', () => {
  const s = setup({ active: false }); const loop = s.mk();
  s.at(30); loop.tick(); assert.equal(s.emits.length, 0);
  const s2 = setup(); const l2 = s2.mk();
  s2.repo.insertHit({ teamId: s2.teamId, checkpointSeq: 2, at: T0 + M });
  s2.at(30); l2.tick(); assert.equal(s2.emits.length, 0);
});

test('start draait tick op interval, stop houdt op', async () => {
  const s = setup();
  const loop = createAlertLoop({ repo: s.repo, realtime: { emitAlert: (h, a) => s.emits.push({ h, a }) }, tracking: s.tracking, now: () => s.clock.t, intervalMs: 5, startupGraceMs: 0 });
  s.at(5); loop.start();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(s.emits.length, 1);
  loop.stop(); s.at(10);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(s.emits.length, 1);
});

test('tick gooit nooit, ook niet bij DB-fout', () => {
  const repo = { getActiveHike() { throw new Error('db weg'); } };
  const loop = createAlertLoop({ repo, realtime: {}, tracking: {}, now: () => 0 });
  const orig = console.error; console.error = () => {};
  try { assert.doesNotThrow(() => loop.tick()); } finally { console.error = orig; }
});

test('R4: laatste checkpoint via override op hit -> geen alert', () => {
  const s = setup(); const loop = s.mk();
  s.repo.setOverride({ teamId: s.teamId, checkpointSeq: 2, status: 'hit', by: 'Anna', at: T0 });
  s.at(30); loop.tick(); assert.equal(s.emits.length, 0);
});

test('POST /api/alerts/:id/dismiss', async () => {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => 42 });
  const repo = createRepo(db);
  const rt = app.locals.deps.realtime; const emits = [];
  rt.emitAlertDismissed = ((orig) => (...a) => { emits.push(a); return orig(...a); })(rt.emitAlertDismissed);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  try {
    const hikeId = repo.createHike({ name: 'T' });
    const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
    const id = repo.insertAlert({ teamId, refAt: 0, n: 1, createdAt: 1 });
    const post = async (p, tok) => (await fetch(base + p, { method: 'POST', headers: tok ? { authorization: `Bearer ${tok}` } : {} })).status;
    assert.equal(await post(`/api/alerts/${id}/dismiss`), 401);
    const { token } = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
    assert.equal(await post('/api/alerts/9999/dismiss', token), 404);
    assert.equal(await post(`/api/alerts/${id}/dismiss`, token), 200);
    const a = repo.listAlerts(hikeId)[0];
    assert.equal(a.dismissedAt, 42); assert.equal(a.dismissedBy, 'Anna');
    assert.deepEqual(emits, [[hikeId, { id }]]);
    assert.equal(repo.listAlerts(hikeId, { open: true }).length, 0);
    assert.equal(await post(`/api/alerts/${id}/dismiss`, token), 200);
    assert.equal(repo.listAlerts(hikeId)[0].dismissedAt, 42);
    assert.ok(repo.listLog(hikeId).some((l) => l.action === 'alert.dismiss'));
  } finally { io.close(); await new Promise((r) => httpServer.close(() => r())); }
});

test('handmatige hit-override reset de meldreferentie', () => {
  const s = setup(); const loop = s.mk();
  s.repo.setOverride({ teamId: s.teamId, checkpointSeq: 0, status: 'hit', by: 'Anna', at: T0 + 4 * M });
  s.at(5); loop.tick(); assert.equal(s.emits.length, 0);
  s.at(9); loop.tick(); assert.equal(s.emits.length, 1);
  assert.equal(s.tracking.progressOf(s.repo.getTeam(s.teamId), s.repo.listCheckpoints(s.hikeId)).lastHitAt, T0 + 4 * M);
});

test('startupGraceMs: geen meldingen in de eerste periode na start van de loop', () => {
  const s = setup();
  s.at(12);
  const loop = createAlertLoop({ repo: s.repo, realtime: { emitAlert: (h, a) => s.emits.push({ h, a }) }, tracking: s.tracking, now: () => s.clock.t });
  loop.tick(); assert.equal(s.emits.length, 0);
  s.at(12 + 89 / 60); loop.tick(); assert.equal(s.emits.length, 0);
  s.at(12 + 90 / 60); loop.tick(); assert.equal(s.emits.length, 1);
  assert.equal(s.emits[0].a.minutes, 10);
});

test('team zonder geraakte startcirkel krijgt na alertMinutes zonder checkpoint een melding', () => {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'T' });
  const route = [[52, 4.9], [52.01, 4.9]];
  repo.setRoute(hikeId, route, 1112);
  repo.replaceCheckpoints(hikeId, [2, 5, 8].map((i, seq) => ({ seq, lat: 52 + i / 1000, lon: 4.9, routeDistanceM: i * 111.2 })));
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  repo.setHikeStatus(hikeId, 'active', T0);
  const clock = { t: T0 };
  const emits = [];
  const noop = () => {};
  const realtime = { emitAlert: (h, a) => emits.push(a), emitLocation: noop, emitProgress: noop, emitClock: noop };
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const loop = createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  const team = { role: 'team', teamId, hikeId };
  // Telefoon pas 150 m na de start aan; loopt naar cp 0 (222 m) en blijft daarna staan.
  tracking.ingest(team, [{ lat: 52.00135, lon: 4.9, accuracy: 5, ts: T0 }, { lat: 52.002, lon: 4.9, accuracy: 5, ts: T0 + M }]);
  assert.equal(repo.listClockEvents(teamId).length, 1);
  clock.t = T0 + 5.9 * M; loop.tick(); assert.equal(emits.length, 0);
  clock.t = T0 + 6 * M; loop.tick();
  assert.equal(emits.length, 1); assert.equal(emits[0].minutes, 5);
});

// --- Melding "buiten de route" (Uitbreiding Taak 2) ---
function offSetup({ start = true, hit = false } = {}) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'T', settings: { alertMinutes: 60 } });
  repo.setRoute(hikeId, [[52, 4.9], [52.01, 4.9]], 1112);
  repo.replaceCheckpoints(hikeId, [2, 5, 8].map((i, seq) => ({ seq, lat: 52 + i / 1000, lon: 4.9, routeDistanceM: i * 111.2 })));
  const teamId = repo.createTeam({ hikeId, name: 'Rode Rakkers', color: 'rood', code: 'AAAAAA' });
  repo.setHikeStatus(hikeId, 'active', T0);
  if (start) repo.insertClockEvent({ teamId, type: 'start', at: T0 });
  if (hit) repo.insertHit({ teamId, checkpointSeq: 0, at: T0 });
  const clock = { t: T0 };
  const emits = [];
  const realtime = { emitAlert: (h, a) => emits.push(a) };
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const loop = createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  // 80 m oost van de route vanaf minuut 1
  const fix = (min, lon) => repo.insertFixes([{ hikeId, teamId, lat: 52.003, lon, accuracy: 5, ts: T0 + min * M, receivedAt: T0 + min * M }]);
  fix(0, 4.9); for (let m = 1; m <= 12; m++) fix(m, 4.90117);
  return { repo, hikeId, teamId, clock, emits, loop, fix, at: (min) => { clock.t = T0 + min * M; } };
}

test('buiten de route: melding na offRouteMinutes, met kind en werkelijke minuten; opnieuw na elke 3 min', () => {
  const s = offSetup();
  s.at(3.9); s.loop.tick(); assert.equal(s.emits.length, 0);
  s.at(4.5); s.loop.tick();
  assert.equal(s.emits.length, 1);
  assert.deepEqual(s.emits[0], { id: s.emits[0].id, teamId: s.teamId, teamName: 'Rode Rakkers', color: 'rood', kind: 'off_route', minutes: 3, createdAt: T0 + 4.5 * M });
  s.at(5); s.loop.tick(); assert.equal(s.emits.length, 1);
  s.at(7); s.loop.tick(); assert.equal(s.emits.length, 2); assert.equal(s.emits[1].minutes, 6);
  const a = s.repo.listAlerts(s.hikeId);
  assert.deepEqual(a.map((x) => [x.kind, x.n, x.refAt]), [['off_route', 1, T0 + M], ['off_route', 2, T0 + M]]);
});

test('buiten de route: niet zonder lopende klok en zonder hits; wel met hit; niet na stop of in pauze', () => {
  const s = offSetup({ start: false }); s.at(10); s.loop.tick(); assert.equal(s.emits.length, 0);
  const h = offSetup({ start: false, hit: true }); h.at(4); h.loop.tick(); assert.equal(h.emits.length, 1);
  const f = offSetup(); f.repo.insertClockEvent({ teamId: f.teamId, type: 'stop', at: T0 + M });
  f.at(10); f.loop.tick(); assert.equal(f.emits.length, 0);
  const p = offSetup(); p.repo.insertClockEvent({ teamId: p.teamId, type: 'pause', at: T0 + M });
  p.at(10); p.loop.tick(); assert.equal(p.emits.length, 0);
});

test('buiten de route: terug op route reset, nieuwe afwijking geeft weer melding', () => {
  const s = offSetup();
  s.at(4); s.loop.tick(); assert.equal(s.emits.length, 1);
  s.fix(12.5, 4.9);
  s.at(13); s.loop.tick(); assert.equal(s.emits.length, 1);
  for (let m = 14; m <= 17; m++) s.fix(m, 4.90117);
  s.at(16.9); s.loop.tick(); assert.equal(s.emits.length, 1);
  s.at(17); s.loop.tick(); assert.equal(s.emits.length, 2); assert.equal(s.emits[1].minutes, 3);
});

test('Eindreview: fout in de buiten-de-routecontrole blokkeert de geen-checkpointmelding niet', (t) => {
  const s = offSetup();
  s.repo.listFixes = () => { throw new Error('kapot'); };
  t.mock.method(console, 'error', () => {});
  s.at(60); s.loop.tick();
  assert.deepEqual(s.emits.map((a) => a.kind), ['no_checkpoint']);
});

test('Ronde 2 Taak 16: buiten de route leest na de eerste ronde alleen fixes vanaf de laatste fix op de route (zelfde uitkomst)', () => {
  const s = offSetup();
  const calls = [];
  const orig = s.repo.listFixes;
  s.repo.listFixes = (q) => { calls.push(q); return orig(q); };
  s.at(4); s.loop.tick(); assert.equal(s.emits.length, 1);
  assert.equal(calls.at(-1).since, undefined); // eerste ronde: alles
  s.at(7); s.loop.tick(); assert.equal(s.emits.length, 2); assert.equal(s.emits[1].minutes, 6);
  assert.equal(calls.at(-1).since, T0); // laatste fix op de route (minuut 0)
  s.fix(12.5, 4.9); // terug op de route
  s.at(13); s.loop.tick(); assert.equal(s.emits.length, 2);
  for (let m = 14; m <= 17; m++) s.fix(m, 4.90117);
  s.at(14); s.loop.tick();
  assert.equal(calls.at(-1).since, T0 + 12.5 * M);
  s.at(17); s.loop.tick(); assert.equal(s.emits.length, 3); assert.equal(s.emits[2].minutes, 3);
});
