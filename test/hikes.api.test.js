import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { clockState } from '../server/logic/clock.js';

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { httpServer, io } = createApp({ db, config, now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
      authorization: `Bearer ${login.token}`, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* svg */ }
    return { status: r.status, body: json, text, type: r.headers.get('content-type') };
  };
  try { await fn({ base, call, repo, clock, io }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

async function readyHike(call, repo, name = 'Abcoude') {
  const { body } = await call('POST', '/api/hikes', { name, date: '2026-12-05' });
  repo.setRoute(body.id, [[52.2, 4.9], [52.21, 4.91]], 1500);
  repo.replaceCheckpoints(body.id, [{ seq: 1, lat: 52.2, lon: 4.9 }]);
  const t = await call('POST', `/api/hikes/${body.id}/teams`, { name: 'Rood team', color: 'rood' });
  return { hikeId: body.id, teamId: t.body.id };
}

test('requires leiding', () => withServer(async ({ base }) => {
  assert.equal((await fetch(base + '/api/hikes')).status, 401);
}));

test('lifecycle concept -> active -> finished -> active -> finished; second activation 409', () =>
  withServer(async ({ call, repo, clock }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    const other = await readyHike(call, repo, 'Ander');
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    const r2 = await call('POST', `/api/hikes/${other.hikeId}/activate`);
    assert.equal(r2.status, 409); assert.deepEqual(r2.body, { error: 'Er is al een actieve hike' });
    const del = await call('DELETE', `/api/hikes/${hikeId}`);
    assert.equal(del.status, 409); assert.deepEqual(del.body, { error: 'Een actieve hike kan niet verwijderd worden' });
    const code = (await call('GET', `/api/hikes/${hikeId}`)).body.teams[0].code;
    repo.insertClockEvent({ teamId, type: 'start', at: clock.t });
    clock.t += 60_000;
    const f = await call('POST', `/api/hikes/${hikeId}/finish`);
    assert.equal(f.status, 200);
    const st = clockState(repo.listClockEvents(teamId), clock.t + 1000);
    assert.equal(st.status, 'finished'); assert.equal(st.finishedAt, clock.t); assert.equal(st.elapsedMs, 60_000);
    assert.equal(repo.listClockEvents(teamId).at(-1).by, 'Anna');
    assert.equal(repo.getHike(hikeId).status, 'finished'); assert.equal(repo.getHike(hikeId).finishedAt, clock.t);
    const tl = await call('POST', '/api/auth/team', { code, name: 'Piet', phone: '0611111111' });
    assert.equal(tl.status, 403);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 409);
    const pf = await call('PATCH', `/api/hikes/${hikeId}`, { name: 'Nee' });
    assert.equal(pf.status, 409); assert.deepEqual(pf.body, { error: 'Hike is afgerond' });
    assert.equal(repo.getHike(hikeId).name, 'Abcoude');
    const list = await call('GET', '/api/hikes');
    assert.deepEqual(list.body.find((h) => h.id === hikeId).fastest, { teamName: 'Rood team', totalMs: 60_000 });
    assert.equal(list.body.find((h) => h.id === hikeId).teamCount, 1);
    assert.equal(list.body.find((h) => h.id === other.hikeId).fastest, null);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/reopen`)).status, 200);
    assert.equal(repo.getHike(hikeId).status, 'active');
    assert.equal(repo.getHike(hikeId).finishedAt, null);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
    assert.equal(repo.getHike(hikeId).status, 'finished');
    assert.ok(repo.listLog(hikeId).some((l) => l.action === 'finish' && l.actor === 'Anna'));
    assert.equal((await call('DELETE', `/api/hikes/${hikeId}`)).status, 200);
    assert.equal((await call('GET', `/api/hikes/${hikeId}`)).status, 404);
  }));

test('reopen blocked when another hike is active', () => withServer(async ({ call, repo }) => {
  const a = await readyHike(call, repo);
  const b = await readyHike(call, repo, 'B');
  await call('POST', `/api/hikes/${a.hikeId}/activate`);
  await call('POST', `/api/hikes/${a.hikeId}/finish`);
  await call('POST', `/api/hikes/${b.hikeId}/activate`);
  const r = await call('POST', `/api/hikes/${a.hikeId}/reopen`);
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Er is al een actieve hike' });
}));

test('activate without route/teams -> 400', () => withServer(async ({ call }) => {
  const { body } = await call('POST', '/api/hikes', { name: 'Leeg', date: '2026-12-05' });
  const r = await call('POST', `/api/hikes/${body.id}/activate`);
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Route of teams ontbreken' });
}));

test('copyFrom copies route, checkpoints, settings, teams with new codes', () => withServer(async ({ call, repo }) => {
  const { hikeId } = await readyHike(call, repo);
  await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Geel', color: 'geel' });
  await call('PATCH', `/api/hikes/${hikeId}`, { settings: { radiusM: 20 } });
  const c = await call('POST', '/api/hikes', { name: 'Kopie', date: '2027-01-01', copyFrom: hikeId });
  const a = (await call('GET', `/api/hikes/${hikeId}`)).body;
  const b = (await call('GET', `/api/hikes/${c.body.id}`)).body;
  assert.deepEqual(b.hike.route, a.hike.route);
  assert.equal(b.hike.routeLengthM, 1500);
  assert.equal(b.hike.settings.radiusM, 20);
  assert.equal(b.checkpoints.length, 1);
  assert.deepEqual(b.teams.map((t) => [t.name, t.color]), a.teams.map((t) => [t.name, t.color]));
  for (const t of b.teams) assert.ok(!a.teams.some((x) => x.code === t.code));
  assert.equal(b.hike.status, 'concept');
  assert.equal((await call('POST', '/api/hikes', { name: 'K', date: 'x', copyFrom: 999 })).status, 404);
}));

test('teams: max 4, unique color, validation, edits, new code, qr', () => withServer(async ({ call, repo }) => {
  const { hikeId, teamId } = await readyHike(call, repo);
  let r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Twee', color: 'rood' });
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Kleur is al in gebruik' });
  assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: '  ', color: 'geel' })).status, 400);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'X', color: 'paars' })).status, 400);
  for (const color of ['geel', 'blauw', 'groen']) {
    assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: color, color })).status, 200);
  }
  r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Vijf', color: 'rood' });
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Maximaal 4 teams' });
  const old = repo.getTeam(teamId).code;
  r = await call('POST', `/api/teams/${teamId}/new-code`);
  assert.notEqual(r.body.code, old); assert.equal(repo.getTeam(teamId).code, r.body.code);
  assert.equal((await call('PATCH', `/api/teams/${teamId}`, { name: 'Rode Leeuwen' })).status, 200);
  assert.equal(repo.getTeam(teamId).name, 'Rode Leeuwen');
  const q = await call('GET', `/api/teams/${teamId}/qr.svg`, null, { 'x-forwarded-proto': 'https' });
  assert.equal(q.status, 200); assert.match(q.type, /image\/svg\+xml/);
  assert.ok(q.text.trimStart().startsWith('<svg'));
  assert.ok(q.text.includes(`https://localhost:`));
  assert.ok(q.text.includes(`/?code=${r.body.code}`)); assert.ok(!q.text.includes(`patrol.html`));
  assert.equal((await call('DELETE', `/api/teams/${teamId}`)).status, 200);
  assert.equal(repo.listTeams(hikeId).length, 3);
  assert.equal((await call('GET', '/api/teams/9999/qr.svg')).status, 404);
  assert.ok(repo.listLog(hikeId).some((l) => l.action === 'team.delete'));
}));

test('settings validation and patch merge', () => withServer(async ({ call }) => {
  const { body } = await call('POST', '/api/hikes', { name: 'S', date: '2026-12-05' });
  let r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { radiusM: 60 } });
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Afstreepstraal moet tussen 5 en 50 m liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { maxSpeedMps: 0.5 } });
  assert.deepEqual(r.body, { error: 'Maximale snelheid moet tussen 1 en 100 m/s liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { progressSlackM: 1001 } });
  assert.deepEqual(r.body, { error: 'Voortgangsmarge moet tussen 0 en 1000 m liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { progressWindowM: 501 } });
  assert.deepEqual(r.body, { error: 'Voortgangsvenster moet tussen 0 en 500 m liggen' });
  assert.equal((await call('PATCH', `/api/hikes/${body.id}`, { settings: { maxSpeedMps: 30, progressSlackM: 0 } })).status, 200);
  for (const s of [{ alertMinutes: 0 }, { lookahead: 2.5 }, { mergeM: -1 }, { radiusM: 'x' }]) {
    assert.equal((await call('PATCH', `/api/hikes/${body.id}`, { settings: s })).status, 400);
  }
  r = await call('PATCH', `/api/hikes/${body.id}`, { name: 'Nieuw', settings: { alertMinutes: 1 } });
  assert.equal(r.status, 200);
  const h = (await call('GET', `/api/hikes/${body.id}`)).body.hike;
  assert.equal(h.name, 'Nieuw'); assert.equal(h.date, '2026-12-05');
  assert.equal(h.settings.alertMinutes, 1); assert.equal(h.settings.radiusM, 15);
  assert.equal((await call('POST', '/api/hikes', { date: '2026-12-05' })).status, 400);
  assert.equal((await call('PATCH', '/api/hikes/999', { name: 'x' })).status, 404);
}));

test('team create/delete only in concept; edits blocked when finished', () => withServer(async ({ call, repo }) => {
  const { hikeId, teamId } = await readyHike(call, repo);
  await call('POST', `/api/hikes/${hikeId}/activate`);
  let r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Geel', color: 'geel' });
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Teams kunnen alleen in concept worden aangepast' });
  assert.equal((await call('DELETE', `/api/teams/${teamId}`)).status, 409);
  assert.equal((await call('PATCH', `/api/teams/${teamId}`, { name: 'Ok' })).status, 200);
  await call('POST', `/api/hikes/${hikeId}/finish`);
  r = await call('POST', `/api/teams/${teamId}/new-code`);
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Hike is afgerond' });
}));

test('activate/finish/reopen emit `hike` to all leiding sockets', () => withServer(async ({ call, repo, io }) => {
  const sent = [];
  const origTo = io.to.bind(io);
  io.to = (room) => { const b = origTo(room); return { emit: (evt, msg) => { sent.push({ room, evt, msg }); return b.emit(evt, msg); } }; };
  const { hikeId } = await readyHike(call, repo);
  await call('POST', `/api/hikes/${hikeId}/activate`);
  await call('POST', `/api/hikes/${hikeId}/finish`);
  await call('POST', `/api/hikes/${hikeId}/reopen`);
  const hikeEvents = sent.filter((s) => s.evt === 'hike');
  assert.deepEqual(hikeEvents.map((s) => [s.room, s.msg.id, s.msg.status]),
    [['leiding', hikeId, 'active'], ['leiding', hikeId, 'finished'], ['leiding', hikeId, 'active']]);
}));

test('accuracy: median/p90 per team from fixes; n=0 gives nulls; unknown hike 404', () =>
  withServer(async ({ call, repo }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    const t2 = (await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Geel', color: 'geel' })).body.id;
    repo.insertFixes([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((a, i) => ({ hikeId, teamId, lat: 52.2, lon: 4.9, accuracy: a, ts: i })));
    repo.insertFixes([{ hikeId, teamId: null, leidingName: 'Anna', lat: 52.2, lon: 4.9, accuracy: 99, ts: 1 }]);
    const r = await call('GET', `/api/hikes/${hikeId}/accuracy`);
    assert.equal(r.status, 200);
    const a = r.body.teams.find((t) => t.teamId === teamId);
    assert.deepEqual(a, { teamId, medianM: 5.5, p90M: 9, n: 10 });
    assert.deepEqual(r.body.teams.find((t) => t.teamId === t2), { teamId: t2, medianM: null, p90M: null, n: 0 });
    assert.equal((await call('GET', '/api/hikes/9999/accuracy')).status, 404);
  }));

test('startRadiusM: 9 en 201 geweigerd, 10 en 200 geaccepteerd', async () => {
  const { validateSettings } = await import('../server/services/hikeService.js');
  for (const v of [9, 201]) assert.throws(() => validateSettings({ startRadiusM: v }), /Startstraal moet tussen 10 en 200 m/);
  for (const v of [10, 200]) assert.deepEqual(validateSettings({ startRadiusM: v }), { startRadiusM: v });
});

test('Uitbreiding Taak 9: /live levert contacts per team en phone per leiding; zonder contact [] / null', () =>
  withServer(async ({ base, call, repo }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    const t2 = (await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Geel', color: 'geel' })).body.id;
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    const code = (await call('GET', `/api/hikes/${hikeId}`)).body.teams.find((t) => t.id === teamId).code;
    const loginTeam = (name, phone) => fetch(base + '/api/auth/team', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name, phone }) }).then((r) => r.json());
    await loginTeam('Piet', '0611111111');
    const kees = await loginTeam('Kees', '0622222222');
    repo.insertFixes([{ hikeId, teamId: null, leidingName: 'Anna', lat: 52.2, lon: 4.9, accuracy: 5, ts: 1 },
      { hikeId, teamId: null, leidingName: 'Bert', lat: 52.2, lon: 4.9, accuracy: 5, ts: 2 }]);
    const r = await call('GET', `/api/hikes/${hikeId}/live`);
    assert.equal(r.status, 200);
    const names = r.body.teams.find((t) => t.id === teamId).contacts.map((c) => c.name).sort();
    assert.deepEqual(names, ['Kees', 'Piet']);
    assert.deepEqual(Object.keys(r.body.teams.find((t) => t.id === teamId).contacts[0]).sort(), ['name', 'phone']);
    assert.ok(r.body.teams.find((t) => t.id === teamId).contacts.some((c) => c.phone === '+31622222222'));
    assert.deepEqual(r.body.teams.find((t) => t.id === t2).contacts, []);
    assert.equal(r.body.leiding.find((l) => l.name === 'Anna').phone, '+31612345678');
    assert.equal(r.body.leiding.find((l) => l.name === 'Bert').phone, null);
    const teamLive = await fetch(base + `/api/hikes/${hikeId}/live`, { headers: { authorization: `Bearer ${kees.token}` } });
    assert.equal(teamLive.status, 403);
  }));
