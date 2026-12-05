import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { clockState } from '../server/logic/clock.js';
import { signToken } from '../server/auth.js';
import { accuracyOverzicht } from '../server/routes/hikes.js';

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
  // Ronde 2 Taak 9: geclaimd, anders zet activeren het team uit. Direct in de repo: inloggen zou contacten opslaan,
  // en de tests hieronder rekenen op teams zonder contact.
  repo.claimTeam(t.body.id, 1);
  return { hikeId: body.id, teamId: t.body.id };
}

test('requires leiding', () => withServer(async ({ base }) => {
  assert.equal((await fetch(base + '/api/hikes')).status, 401);
}));

test('lifecycle concept -> active -> finished; second activation 409; heropenen bestaat niet meer', () =>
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
    assert.equal(pf.status, 409); assert.deepEqual(pf.body, { error: 'Deze hike is afgerond en kan niet meer worden gewijzigd.' });
    assert.equal(repo.getHike(hikeId).name, 'Abcoude');
    const list = await call('GET', '/api/hikes');
    assert.deepEqual(list.body.find((h) => h.id === hikeId).fastest, { teamName: 'Rood team', totalMs: 60_000 });
    assert.equal(list.body.find((h) => h.id === hikeId).teamCount, 1);
    assert.equal(list.body.find((h) => h.id === other.hikeId).fastest, null);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/reopen`)).status, 404);
    assert.equal(repo.getHike(hikeId).status, 'finished');
    assert.ok(repo.listLog(hikeId).some((l) => l.action === 'finish' && l.actor === 'Anna'));
    assert.equal((await call('DELETE', `/api/hikes/${hikeId}`)).status, 200);
    assert.equal((await call('GET', `/api/hikes/${hikeId}`)).status, 404);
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

test('teams: max 6, unique color, validation, edits, new code, qr', () => withServer(async ({ call, repo }) => {
  const { hikeId, teamId } = await readyHike(call, repo);
  let r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Twee', color: 'rood' });
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Kleur is al in gebruik' });
  assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: '  ', color: 'geel' })).status, 400);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'X', color: 'roze' })).status, 400);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'X', color: 'geen' })).status, 400);
  for (const color of ['geel', 'blauw', 'paars']) {
    assert.equal((await call('POST', `/api/hikes/${hikeId}/teams`, { name: color, color })).status, 200);
  }
  // Zonder kleur: eerste vrije in de vaste volgorde (K10) → groen, daarna oranje.
  for (const verwacht of ['groen', 'oranje']) {
    r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: verwacht });
    assert.equal(r.status, 200); assert.equal(repo.getTeam(r.body.id).color, verwacht);
  }
  r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Zeven', color: 'rood' });
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Maximaal 6 patrouilles' });
  r = await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Zeven' });
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Maximaal 6 patrouilles' });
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
  assert.ok(q.text.includes('data-logo="hike-tracker"'), 'logo in het midden');
  assert.equal((await call('DELETE', `/api/teams/${teamId}`)).status, 200);
  assert.equal(repo.listTeams(hikeId).length, 5);
  assert.equal((await call('GET', '/api/teams/9999/qr.svg')).status, 404);
  assert.ok(repo.listLog(hikeId).some((l) => l.action === 'team.delete'));
}));

test('settings validation and patch merge', () => withServer(async ({ call }) => {
  const { body } = await call('POST', '/api/hikes', { name: 'S', date: '2026-12-05' });
  let r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { radiusM: 60 } });
  assert.equal(r.status, 400); assert.deepEqual(r.body, { error: 'Afstreepstraal moet tussen 5 en 50 m liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { maxSpeedMps: 0.5 } });
  assert.deepEqual(r.body, { error: 'Hoogste loopsnelheid moet tussen 1 en 100 m/s liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { progressSlackM: 1001 } });
  assert.deepEqual(r.body, { error: 'Extra afstand bovenop de loopsnelheid moet tussen 0 en 1000 m liggen' });
  r = await call('PATCH', `/api/hikes/${body.id}`, { settings: { progressWindowM: 501 } });
  assert.deepEqual(r.body, { error: 'Ruimte vóór en achter de patrouille moet tussen 0 en 500 m liggen' });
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
  assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'Deze hike is afgerond en kan niet meer worden gewijzigd.' });
}));

test('activate/finish emit `hike` to all leiding sockets', () => withServer(async ({ call, repo, io }) => {
  const sent = [];
  const origTo = io.to.bind(io);
  io.to = (room) => { const b = origTo(room); return { emit: (evt, msg) => { sent.push({ room, evt, msg }); return b.emit(evt, msg); } }; };
  const { hikeId } = await readyHike(call, repo);
  await call('POST', `/api/hikes/${hikeId}/activate`);
  await call('POST', `/api/hikes/${hikeId}/finish`);
  const hikeEvents = sent.filter((s) => s.evt === 'hike');
  assert.deepEqual(hikeEvents.map((s) => [s.room, s.msg.id, s.msg.status]),
    [['leiding', hikeId, 'active'], ['leiding', hikeId, 'finished']]);
}));

test('accuracy-overzicht: laatste 3 afgeronde hikes met patrouillemetingen, alleen samengevoegd', () =>
  withServer(async ({ base, call, repo }) => {
    const leeg = await call('GET', '/api/hikes/accuracy-overzicht');
    assert.equal(leeg.status, 200);
    assert.deepEqual(leeg.body, { leeg: true, teWeinig: false, hikes: [], n: 0, medianM: null, p75M: null, p90M: null, p95M: null, banden: [], cumul: [] });
    const mk = (name, date, status, finishedAt) => {
      const id = repo.createHike({ name, date });
      if (status !== 'concept') repo.setHikeStatus(id, status, finishedAt);
      const team = repo.createTeam({ hikeId: id, name: `Team ${name}`, color: 'rood', code: `C${id}XXXXX`.slice(0, 6) });
      return { id, team };
    };
    const fx = (h, accs, teamId = h.team) => repo.insertFixes(accs.map((accuracy, i) =>
      ({ hikeId: h.id, teamId, leidingName: teamId ? null : 'Anna', lat: 52, lon: 4.9, accuracy, ts: i })));
    const oud = mk('Oud', '2026-01-01', 'finished', 100); fx(oud, [999, 999]);
    const h1 = mk('Een', '2026-02-01', 'finished', 200); fx(h1, [1, 2, 3, 4, 5]);
    for (const [i, accs, color] of [[2, [6, 7], 'geel'], [3, [8, 9, 10], 'blauw']]) fx(h1, accs, repo.createTeam({ hikeId: h1.id, name: `Extra ${i}`, color, code: `E${i}XXXX` }));
    const zonder = mk('Zonder', '2026-02-15', 'finished', 250); fx(zonder, [null, null]); fx(zonder, [3], null);
    const h2 = mk('Twee', '2026-03-01', 'finished', 300); fx(h2, [12, 15, 30, 60, null]);
    const t2b = repo.createTeam({ hikeId: h2.id, name: 'Geel', color: 'geel', code: 'GEELXX' }); fx(h2, [20], t2b);
    const h3 = mk('Drie', '2026-04-01', 'finished', 400); fx(h3, [4, 6, 8]); fx(h3, [500, 500], null);
    const actief = mk('Actief', '2026-05-01', 'active', 500); fx(actief, [1000]);
    const concept = mk('Concept', '2026-06-01', 'concept'); fx(concept, [1000]);
    const r = await call('GET', '/api/hikes/accuracy-overzicht');
    assert.equal(r.status, 200);
    // 18 waarden: 1..10, 12,15,30,60,20, 4,6,8 → gesorteerd 1,2,3,4,4,5,6,6,7,8,8,9,10,12,15,20,30,60
    assert.deepEqual(r.body, {
      leeg: false, teWeinig: false, n: 18, medianM: 8, p75M: 12, p90M: 30, p95M: 60,
      banden: [{ tot: 5, pct: 33 }, { tot: 10, pct: 39 }, { tot: 20, pct: 17 }, { tot: 50, pct: 6 }, { tot: null, pct: 6 }],
      cumul: [[5, 33], [10, 72], [15, 83], [20, 89], [25, 89], [30, 94], [40, 94], [50, 94], [75, 100], [100, 100], [150, 100], [200, 100]]
        .map(([tot, pct]) => ({ tot, pct })),
      // M5: per-hike-cijfers alleen bij ≥ 3 patrouilles met metingen; anders alleen naam, datum, aantal.
      hikes: [
        { name: 'Drie', date: '2026-04-01', n: 3, medianM: null, p90M: null },
        { name: 'Twee', date: '2026-03-01', n: 5, medianM: null, p90M: null },
        { name: 'Een', date: '2026-02-01', n: 10, medianM: 6, p90M: 9 },
      ] });
    assert.doesNotMatch(r.text, /teamId|Team |Geel|Anna/);
    assert.equal((await call('GET', `/api/hikes/${h1.id}/accuracy`)).status, 404);
    assert.equal((await fetch(base + '/api/hikes/accuracy-overzicht')).status, 401);
    const team = signToken({ role: 'team', teamId: h1.team, hikeId: h1.id }, 's');
    assert.equal((await fetch(base + '/api/hikes/accuracy-overzicht', { headers: { authorization: `Bearer ${team}` } })).status, 403);
  }));

test('accuracy-overzicht: hike zonder finished_at komt achteraan (terugval date, dan id)', () =>
  withServer(async ({ call, repo }) => {
    const ids = [['A', '2026-01-01', 10], ['B', '2026-05-01', null], ['C', '2026-03-01', null], ['D', '2026-02-01', 20]].map(([name, date, fin]) => {
      const id = repo.createHike({ name, date }); repo.setHikeStatus(id, 'finished', fin);
      const t = repo.createTeam({ hikeId: id, name: 'x', color: 'rood', code: `Z${id}XXXX`.slice(0, 6) });
      repo.insertFixes([{ hikeId: id, teamId: t, lat: 52, lon: 4.9, accuracy: 5, ts: 1 }]);
      return id;
    });
    assert.ok(ids.length);
    assert.deepEqual((await call('GET', '/api/hikes/accuracy-overzicht')).body.hikes.map((h) => h.name), ['D', 'A', 'B']);
  }));

test('accuracy-overzicht: minder dan 3 patrouilles samen → alleen een vlag, geen cijfers', () =>
  withServer(async ({ call, repo }) => {
    const id = repo.createHike({ name: 'Klein', date: '2026-01-01' }); repo.setHikeStatus(id, 'finished', 10);
    for (const color of ['rood', 'geel']) {
      const t = repo.createTeam({ hikeId: id, name: color, color, code: `K${color}XX`.slice(0, 6) });
      repo.insertFixes([{ hikeId: id, teamId: t, lat: 52, lon: 4.9, accuracy: 7, ts: 1 }]);
    }
    assert.deepEqual((await call('GET', '/api/hikes/accuracy-overzicht')).body,
      { leeg: false, teWeinig: true, n: 2, medianM: null, p75M: null, p90M: null, p95M: null, banden: [], cumul: [],
        hikes: [{ name: 'Klein', date: '2026-01-01', n: 2, medianM: null, p90M: null }] });
  }));

test('accuracyOverzicht: cache op ids + finished_at, fixes niet opnieuw gelezen', () => {
  let reads = 0;
  let hikes = [{ id: 1, name: 'a', date: null, finishedAt: 5 }];
  const repo = { recentFinishedWithAccuracy: () => hikes,
    patrolAccuracies: () => { reads++; return { values: [4, 8], teams: 1 }; } };
  const cache = {};
  const a = accuracyOverzicht(repo, cache);
  assert.equal(reads, 1);
  assert.deepEqual(accuracyOverzicht(repo, cache), a);
  assert.equal(reads, 1);
  hikes = [{ id: 1, name: 'a', date: null, finishedAt: 6 }];
  accuracyOverzicht(repo, cache);
  assert.equal(reads, 2);
});

test('startRadiusM: 9 en 201 geweigerd, 10 en 200 geaccepteerd', async () => {
  const { validateSettings } = await import('../server/services/hikeService.js');
  for (const v of [9, 201]) assert.throws(() => validateSettings({ startRadiusM: v }), /Klok start op afstand van de start moet tussen 10 en 200 m/);
  for (const v of [10, 200]) assert.deepEqual(validateSettings({ startRadiusM: v }), { startRadiusM: v });
});

test('Uitbreiding Taak 9: /live levert contacts per team en phone per leiding; zonder contact [] / null', () =>
  withServer(async ({ base, call, repo }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    const t2 = (await call('POST', `/api/hikes/${hikeId}/teams`, { name: 'Geel', color: 'geel' })).body.id;
    repo.claimTeam(t2, 1); // zonder contact (zie readyHike)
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

// ---- Ronde 2 Taak 8: persoonsgegevens wissen bij afronden (F19, K8) ----
test('afronden wist alle contacten (teams en leiding) en leidinglocaties van die hike; action_log zonder telefoonnummers', () =>
  withServer(async ({ base, call, repo }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    const other = await readyHike(call, repo, 'Ander');
    repo.upsertContact({ hikeId: other.hikeId, teamId: other.teamId, name: 'Blijft', phone: '+31600000009' });
    await call('POST', `/api/hikes/${hikeId}/activate`);
    const code = (await call('GET', `/api/hikes/${hikeId}`)).body.teams[0].code;
    const tl = await fetch(base + '/api/auth/team', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, name: 'Piet', phone: '0611111111' }) });
    assert.equal(tl.status, 200);
    const ll = await fetch(base + '/api/auth/leiding', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'L', name: 'Bert', phone: '0622222222' }) });
    assert.equal(ll.status, 200);
    repo.insertFixes([{ hikeId, teamId: null, leidingName: 'Bert', lat: 52.2, lon: 4.9, accuracy: 5, ts: 1 }]);
    assert.equal(repo.contactsForTeam(teamId).length, 1);
    assert.ok(repo.contactForLeiding('Bert'));
    assert.ok(repo.contactForLeiding('Anna'), 'Anna logde in vóór er een hike was (hike_id NULL)');
    const fixesVoor = repo.listFixes({ hikeId }).length;
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
    assert.equal(repo.contactsForTeam(teamId).length, 0);
    assert.equal(repo.contactForLeiding('Bert'), null);
    assert.equal(repo.contactForLeiding('Anna'), null, 'leidingcontact zonder hike ook weg');
    assert.equal(repo.lastFixesByLeiding(hikeId).length, 0, 'geen leidingnamen meer bij locaties');
    assert.equal(repo.listFixes({ hikeId }).length, fixesVoor, 'locaties zelf blijven');
    assert.equal(repo.contactsForTeam(other.teamId).length, 1, 'contacten van een andere hike blijven');
    // chatberichten: Taak 13 (tabel bestaat nog niet)
    const log = JSON.stringify(repo.listLog(hikeId));
    for (const p of ['0611111111', '611111111', '0622222222', '622222222', '0612345678', '612345678']) {
      assert.ok(!log.includes(p), `action_log bevat ${p}`);
    }
    assert.ok(!log.includes('Piet'));
  }));

test('kopie van een gearchiveerde hike: nieuw concept met route, checkpoints, instellingen, teams; zonder codes, contacten of data', () =>
  withServer(async ({ base, call, repo }) => {
    const { hikeId, teamId } = await readyHike(call, repo);
    await call('PATCH', `/api/hikes/${hikeId}`, { settings: { radiusM: 22 } });
    await call('POST', `/api/hikes/${hikeId}/activate`);
    const code = (await call('GET', `/api/hikes/${hikeId}`)).body.teams[0].code;
    await fetch(base + '/api/auth/team', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, name: 'Piet', phone: '0611111111' }) });
    repo.insertFixes([{ hikeId, teamId, lat: 52.2, lon: 4.9, accuracy: 5, ts: 1 }]);
    await call('POST', `/api/hikes/${hikeId}/finish`);
    const list = (await call('GET', '/api/hikes')).body;
    assert.ok(list.some((h) => h.id === hikeId && h.status === 'finished'));
    const c = await call('POST', '/api/hikes', { name: 'Kopie', date: '2027-01-01', copyFrom: hikeId });
    assert.equal(c.status, 200);
    const b = (await call('GET', `/api/hikes/${c.body.id}`)).body;
    assert.equal(b.hike.status, 'concept');
    assert.equal(b.hike.settings.radiusM, 22);
    assert.equal(b.checkpoints.length, 1);
    assert.equal(b.hike.routeLengthM, 1500);
    assert.deepEqual(b.teams.map((t) => t.name), ['Rood team']);
    assert.notEqual(b.teams[0].code, code);
    assert.equal(repo.contactsForTeam(b.teams[0].id).length, 0);
    assert.equal(repo.listFixes({ hikeId: c.body.id }).length, 0);
    assert.equal(repo.listClockEvents(b.teams[0].id).length, 0);
  }));

test('migratie: contacten van al afgeronde hikes worden bij opstarten gewist; actieve/concept blijven; idempotent', async () => {
  const { migrate } = await import('../server/db/index.js');
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const done = repo.createHike({ name: 'Klaar' });
  const live = repo.createHike({ name: 'Bezig' });
  const t1 = repo.createTeam({ hikeId: done, name: 'A', color: 'rood', code: 'AAAAAA' });
  const t2 = repo.createTeam({ hikeId: live, name: 'B', color: 'rood', code: 'BBBBBB' });
  repo.upsertContact({ hikeId: done, teamId: t1, name: 'Piet', phone: '+31611111111' });
  repo.upsertContact({ hikeId: done, leidingName: 'Bert', name: 'Bert', phone: '+31622222222' });
  repo.upsertContact({ hikeId: live, teamId: t2, name: 'Jan', phone: '+31633333333' });
  repo.insertFixes([{ hikeId: done, teamId: null, leidingName: 'Bert', lat: 52, lon: 4.9, accuracy: 5, ts: 1 },
    { hikeId: done, teamId: t1, lat: 52, lon: 4.9, accuracy: 5, ts: 1 }]);
  repo.upsertContact({ hikeId: null, leidingName: 'Los', name: 'Los', phone: '+31644444444' });
  repo.setHikeStatus(done, 'finished', 5);
  const fixesVoor = repo.listFixes({ hikeId: done }).length;
  repo.setHikeStatus(live, 'active', 5);
  migrate(db);
  assert.equal(repo.contactsForTeam(t1).length, 0);
  assert.equal(repo.contactForLeiding('Bert'), null);
  assert.equal(repo.lastFixesByLeiding(done).length, 0);
  assert.equal(repo.listFixes({ hikeId: done }).length, fixesVoor, 'aantal fixes gelijk');
  assert.ok(repo.contactForLeiding('Los'), 'migratie laat leidingcontacten zonder hike staan');
  assert.equal(repo.listFixes({ hikeId: done, teamId: t1 }).length, 1, 'teamsporen blijven (archief)');
  assert.equal(repo.contactsForTeam(t2).length, 1);
  migrate(db);
  assert.equal(repo.contactsForTeam(t2).length, 1);
});
