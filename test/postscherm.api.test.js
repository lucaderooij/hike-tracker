// Ronde 6 Taak 7 (J12, J15, J16, Q4, Q10): postoverzicht via de API, locatiecheck van de leiding, pauzetijd in de uitslag en CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

const POST = { lat: 52.2872, lon: 4.9651 };

async function metServer(fn, { inst = { pauze: true } } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  try {
    const raw = (method, p, body, token) => fetch(base + p, { method, headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const req = async (method, p, body, token) => { const r = await raw(method, p, body, token); return { status: r.status, body: await r.json().catch(() => null), text: null, r }; };
    const hikeId = repo.createHike({ name: 'Post' });
    repo.setRoute(hikeId, [[52.28, 4.96], [52.29, 4.97]], 2000);
    repo.replaceCheckpoints(hikeId, [{ seq: 0, ...POST, routeDistanceM: 900 }]);
    const cp = repo.listCheckpoints(hikeId)[0];
    const teamA = repo.createTeam({ hikeId, name: 'Uil', color: 'rood', code: 'AAAAAA' });
    const teamB = repo.createTeam({ hikeId, name: 'Vos', color: 'geel', code: 'BBBBBB' });
    const anna = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
    assert.equal((await req('PUT', `/api/checkpoints/${cp.id}/post`, { post: true, instellingen: { naam: 'Molen', ...inst } }, anna)).status, 200);
    for (const code of ['AAAAAA', 'BBBBBB']) assert.equal((await req('POST', '/api/auth/team', { code, name: 'Piet', phone: '0611111111' })).status, 200);
    assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, anna)).status, 200);
    for (const id of [teamA, teamB]) repo.insertClockEvent({ teamId: id, type: 'start', at: clock.t - 60_000, by: 'auto' });
    const plaats = (token, pos, ts = clock.t) => req('POST', '/api/locations', { fixes: [{ lat: pos.lat, lon: pos.lon, accuracy: 5, ts }] }, token);
    const pauze = (teamId, actie, token = anna) => req('POST', `/api/teams/${teamId}/post-pauze`, { actie, checkpointId: cp.id }, token);
    await fn({ req, raw, repo, clock, hikeId, cp, teamA, teamB, anna, plaats, pauze });
  } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('postoverzicht: stand per patrouille en logboek, nieuwste bovenaan', () => metServer(async ({ req, clock, hikeId, cp, teamA, teamB, anna, pauze }) => {
  assert.equal((await pauze(teamA, 'start')).status, 200);
  clock.t += 7 * 60_000;
  assert.equal((await pauze(teamA, 'einde')).status, 200);
  clock.t += 60_000;
  assert.equal((await pauze(teamB, 'start')).status, 200);
  const r = await req('GET', `/api/hikes/${hikeId}/posten/${cp.id}`, undefined, anna);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.post.naam, 'Molen');
  assert.equal(r.body.post.instellingen.pauze, true);
  const st = Object.fromEntries(r.body.patrouilles.map((p) => [p.id, p]));
  assert.equal(st[teamA].stand, 'geweest'); assert.equal(st[teamB].stand, 'nu_hier'); assert.equal(st[teamB].pauze, true);
  assert.deepEqual(r.body.logboek.map((l) => [l.teamId, l.soort, l.reden, l.by]),
    [[teamB, 'aan', 'leiding', 'Anna'], [teamA, 'af', 'leiding', 'Anna'], [teamA, 'aan', 'leiding', 'Anna']]);
  assert.equal((await req('GET', `/api/hikes/${hikeId}/posten/99999`, undefined, anna)).status, 404);
}));

test('Q10: alleen op de post — geen locatie, te oud of te ver → 403; dichtbij werkt; kijken mag altijd', () =>
  metServer(async ({ req, clock, hikeId, cp, teamA, anna, plaats, pauze }) => {
    const geen = await pauze(teamA, 'start');
    assert.equal(geen.status, 403); assert.equal(geen.body.error, 'Je bent niet bij deze post');
    await plaats(anna, { lat: POST.lat + 0.01, lon: POST.lon }); // ± 1100 m
    assert.equal((await pauze(teamA, 'start')).status, 403);
    await plaats(anna, POST); // dichtbij, maar 3 min geleden ontvangen → te oud
    clock.t += 3 * 60_000;
    assert.equal((await pauze(teamA, 'start')).status, 403);
    await plaats(anna, { lat: POST.lat + 0.0005, lon: POST.lon }); // ± 55 m
    assert.equal((await pauze(teamA, 'start')).status, 200);
    clock.t += 3 * 60_000; // locatie nu te oud: ook Verder geweigerd
    assert.equal((await pauze(teamA, 'einde')).status, 403);
    assert.equal((await req('GET', `/api/hikes/${hikeId}/posten/${cp.id}`, undefined, anna)).status, 200);
  }, { inst: { pauze: true, alleenOpLocatie: true, bedienAfstandM: 100 } }));

test('eindreview M-a: telefoon met een klok die 3 min achterloopt → leeftijd telt vanaf ontvangst, bedienen werkt', () =>
  metServer(async ({ clock, teamA, anna, plaats, pauze }) => {
    await plaats(anna, POST, clock.t - 3 * 60_000);
    assert.equal((await pauze(teamA, 'start')).status, 200);
  }, { inst: { pauze: true, alleenOpLocatie: true, bedienAfstandM: 100 } }));

test('Q10: schakelaar uit → werkt overal, ook zonder locatie', () => metServer(async ({ teamA, pauze }) => {
  assert.equal((await pauze(teamA, 'start')).status, 200);
  assert.equal((await pauze(teamA, 'einde')).status, 200);
}));

test('uitslag en CSV: pauzetijd bij posten per patrouille in minuten', () => metServer(async ({ req, raw, clock, hikeId, teamA, anna, pauze }) => {
  await pauze(teamA, 'start');
  clock.t += 7 * 60_000 + 20_000;
  await pauze(teamA, 'einde');
  const r = await req('GET', `/api/hikes/${hikeId}/results`, undefined, anna);
  const a = r.body.teams.find((t) => t.id === teamA);
  assert.equal(a.postPauzeMs, 7 * 60_000 + 20_000);
  const csv = await (await raw('GET', `/api/hikes/${hikeId}/export.csv`, undefined, anna)).text();
  const regels = csv.slice(1).split('\r\n');
  const kop = regels[0].split(';');
  assert.equal(kop.at(-1), 'Pauze bij posten');
  const rij = regels.find((l) => l.includes(';Uil;')).split(';');
  assert.equal(rij.at(-1), '7');
  assert.equal(regels.find((l) => l.includes(';Vos;')).split(';').at(-1), '0');
}));

// Fixronde 1 (Q4): bedienstand voor de grijze knoppen; postHier en postPauzeMs in /live.
test('overzicht geeft bedienen { ok, afstandM, oud } voor de leiding die kijkt', () =>
  metServer(async ({ req, clock, hikeId, cp, anna, plaats }) => {
    const ov = async () => (await req('GET', `/api/hikes/${hikeId}/posten/${cp.id}`, undefined, anna)).body.bedienen;
    assert.deepEqual(await ov(), { ok: false, afstandM: null, oud: true });
    await plaats(anna, { lat: POST.lat + 0.003, lon: POST.lon }); // ± 334 m
    const ver = await ov();
    assert.equal(ver.ok, false); assert.equal(ver.oud, false); assert.ok(ver.afstandM > 300 && ver.afstandM < 370, String(ver.afstandM));
    await plaats(anna, POST);
    assert.deepEqual(await ov(), { ok: true, afstandM: 0, oud: false });
    clock.t += 3 * 60_000;
    assert.deepEqual(await ov(), { ok: false, afstandM: 0, oud: true });
  }, { inst: { pauze: true, alleenOpLocatie: true, bedienAfstandM: 100 } }));

test('overzicht: schakelaar uit → bedienen altijd ok', () => metServer(async ({ req, hikeId, cp, anna }) => {
  assert.equal((await req('GET', `/api/hikes/${hikeId}/posten/${cp.id}`, undefined, anna)).body.bedienen.ok, true);
}));

test('/live: postHier per team (Nu hier bij een post) met bedienstand, en postPauzeMs', () => metServer(async ({ req, repo, clock, hikeId, cp, teamA, teamB, anna, pauze }) => {
  repo.insertPostBezoek({ hikeId, teamId: teamA, checkpointId: cp.id, soort: 'aan', reden: 'qr', at: clock.t });
  await pauze(teamB, 'start'); clock.t += 120_000;
  const live = (await req('GET', `/api/hikes/${hikeId}/live`, undefined, anna)).body;
  const a = live.teams.find((t) => t.id === teamA), b = live.teams.find((t) => t.id === teamB);
  assert.deepEqual(a.postHier, { checkpointId: cp.id, postLabel: 'Molen', pauze: false, bedienen: { ok: true, afstandM: null, oud: true } });
  assert.equal(b.postHier.pauze, true);
  assert.equal(b.postPauzeMs, 120_000); assert.equal(a.postPauzeMs, 0);
}));
