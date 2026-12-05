// Ronde 2 Taak 9 (F14, K6): niet-geclaimde patrouilles worden bij activeren uitgezet en zijn nergens meer zichtbaar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb, migrate } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

const K6 = 'Deze patrouille doet niet mee. Vraag de leiding om hem aan te zetten.';

async function withHike(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const tokens = {};
  const call = async (method, path, body, rol = 'leiding') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
      ...(tokens[rol] ? { authorization: `Bearer ${tokens[rol]}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json, text };
  };
  tokens.leiding = (await call('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const hikeId = repo.createHike({ name: 'Claim', date: '2026-12-05' });
  repo.setRoute(hikeId, [[52.2, 4.9], [52.21, 4.91]], 1500);
  repo.replaceCheckpoints(hikeId, [0, 1, 2].map((seq) => ({ seq, lat: 52.2 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
  const codes = ['AAAAAA', 'BBBBBB', 'CCCCCC', 'DDDDDD'];
  const teamIds = ['rood', 'geel', 'blauw', 'groen'].map((color, i) =>
    repo.createTeam({ hikeId, name: color, color, code: codes[i] }));
  try { await fn({ call, repo, clock, hikeId, teamIds, codes, tokens }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('teamlogin zet claimed_at één keer; uitgezette code geeft K6', () => withHike(async ({ call, repo, clock, hikeId, teamIds }) => {
  assert.equal(repo.getTeam(teamIds[0]).claimedAt, null);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
  // Niemand aangemeld → alle vier uitgezet.
  assert.ok(repo.listTeams(hikeId).every((t) => t.disabledAt != null));
  const r = await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' });
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: K6 });
  assert.equal((await call('POST', `/api/teams/${teamIds[0]}/enable`)).status, 200);
  assert.equal(repo.getTeam(teamIds[0]).disabledAt, null);
  assert.equal(repo.getTeam(teamIds[0]).claimedAt, null, 'aanzetten claimt niet');
  clock.t += 5000;
  assert.equal((await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).status, 200);
  assert.equal(repo.getTeam(teamIds[0]).claimedAt, clock.t);
  const first = clock.t; clock.t += 5000;
  assert.equal((await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Kees', phone: '0622222222' })).status, 200);
  assert.equal(repo.getTeam(teamIds[0]).claimedAt, first, 'alleen de eerste keer');
}));

test('4 teams, 2 geclaimd → na activeren tonen /live en /results er 2; aanzetten → 3', () =>
  withHike(async ({ call, repo, hikeId, teamIds, tokens, codes }) => {
    // Aanmelden via de echte weg: teamlogin op de concept-hike.
    for (const code of [codes[0], codes[2]]) {
      assert.equal((await call('POST', '/api/auth/team', { code, name: 'Piet', phone: '0611111111' })).status, 200);
    }
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    const count = async () => {
      const live = (await call('GET', `/api/hikes/${hikeId}/live`)).body;
      const res = (await call('GET', `/api/hikes/${hikeId}/results`)).body;
      const tracks = (await call('GET', `/api/hikes/${hikeId}/tracks`)).body;
      const csv = (await call('GET', `/api/hikes/${hikeId}/export.csv`)).text;
      return { live: live.teams.length, results: res.teams.length, tracks: tracks.teams.length,
        csvGeel: csv.includes('geel'), list: (await call('GET', '/api/hikes')).body.find((h) => h.id === hikeId).teamCount };
    };
    assert.deepEqual(await count(), { live: 2, results: 2, tracks: 2, csvGeel: false, list: 2 });
    // Beheer ziet wel alle 4, met disabledAt.
    const detail = (await call('GET', `/api/hikes/${hikeId}`)).body;
    assert.equal(detail.teams.length, 4);
    assert.equal(detail.teams.filter((t) => t.disabledAt != null).length, 2);
    assert.deepEqual(repo.actieveTeams(hikeId).map((t) => t.id), [teamIds[0], teamIds[2]]);
    // Stop/Start alle raakt uitgezette teams niet.
    assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' })).status, 200);
    assert.equal(repo.listClockEvents(teamIds[1]).length, 0);
    assert.equal((await call('POST', `/api/teams/${teamIds[1]}/enable`)).status, 200);
    const c = await count();
    assert.equal(c.live, 3); assert.equal(c.results, 3); assert.equal(c.csvGeel, true);
    // Uitzetten werkt ook en weigert daarna het team (ook een bestaand token).
    const tl = await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' });
    tokens.team = tl.body.token;
    assert.equal((await call('GET', '/api/auth/me', undefined, 'team')).status, 200);
    assert.equal((await call('POST', `/api/teams/${teamIds[0]}/disable`)).status, 200);
    assert.equal((await call('GET', '/api/auth/me', undefined, 'team')).status, 403);
    assert.equal((await call('GET', `/api/hikes/${hikeId}/live`)).body.teams.length, 2);
  }));

test('aan/uit: alleen leiding en alleen bij een actieve hike', () => withHike(async ({ call, hikeId, teamIds, tokens }) => {
  assert.equal((await call('POST', `/api/teams/${teamIds[0]}/enable`)).status, 409, 'concept');
  assert.equal((await call('POST', `/api/teams/${teamIds[0]}/disable`)).status, 409, 'concept');
  tokens.team = (await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
  assert.equal((await call('POST', `/api/teams/${teamIds[1]}/enable`, undefined, 'team')).status, 403, 'teamtoken');
  assert.equal((await call('POST', `/api/teams/${teamIds[0]}/disable`, undefined, 'team')).status, 403, 'teamtoken');
  assert.equal((await call('POST', `/api/teams/${teamIds[0]}/enable`, undefined, 'niemand')).status, 401);
  assert.equal((await call('POST', '/api/teams/9999/enable')).status, 404);
}));

test('aanmelden op concept: locatie posten 403 (wachten), na activeren 200; afgerond weigert login', () =>
  withHike(async ({ call, hikeId, tokens }) => {
    const l = await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' });
    assert.equal(l.status, 200); tokens.team = l.body.token;
    const fix = { fixes: [{ lat: 52.2, lon: 4.9, accuracy: 5, ts: 1_000_000 }] };
    const r1 = await call('POST', '/api/locations', fix, 'team');
    assert.equal(r1.status, 403); assert.equal(r1.body.wachten, true);
    assert.equal((await call('POST', '/api/auth/contact', { name: 'Kees', phone: '0622222222' }, 'team')).status, 403);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    assert.equal((await call('POST', '/api/locations', fix, 'team')).status, 200);
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
    assert.equal((await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).status, 403);
  }));

test('kopie van een hike: teams zonder claimed_at/disabled_at', () => withHike(async ({ call, repo, hikeId }) => {
  repo.claimTeam(repo.listTeams(hikeId)[0].id, 1);
  await call('POST', `/api/hikes/${hikeId}/activate`);
  const id = (await call('POST', '/api/hikes', { name: 'Kopie', copyFrom: hikeId })).body.id;
  assert.ok(repo.listTeams(id).every((t) => t.claimedAt == null && t.disabledAt == null));
}));

test('migratie: bestaande teams met contacten of fixes gelden als geclaimd; nooit uitgezet', () => {
  const db = openDb(':memory:');
  db.exec('ALTER TABLE teams DROP COLUMN claimed_at; ALTER TABLE teams DROP COLUMN disabled_at;');
  db.exec(`INSERT INTO hikes (id, name, status, settings_json, created_at) VALUES (1, 'Oud', 'active', '{}', 1);
    INSERT INTO teams (id, hike_id, name, color, code) VALUES (1, 1, 'R', 'rood', 'R1'), (2, 1, 'G', 'geel', 'G1'), (3, 1, 'B', 'blauw', 'B1');
    INSERT INTO fixes (hike_id, team_id, lat, lon, ts, received_at) VALUES (1, 1, 52, 4, 500, 600), (1, 1, 52, 4, 400, 600);
    INSERT INTO contacts (hike_id, team_id, person_name, phone, updated_at) VALUES (1, 2, 'P', '06', 700);`);
  migrate(db); migrate(db);
  const repo = createRepo(db);
  assert.equal(repo.getTeam(1).claimedAt, 400);
  assert.equal(repo.getTeam(2).claimedAt, 700);
  assert.equal(repo.getTeam(3).claimedAt, null);
  assert.ok([1, 2, 3].every((id) => repo.getTeam(id).disabledAt == null));
});

// Ronde 2 eindreview: "Alle aanzetten" in beheer (één endpoint i.p.v. 150 losse aanroepen).
test('enable-all zet alle uitgezette patrouilles van een actieve hike aan, claimt niet', () =>
  withHike(async ({ call, repo, hikeId }) => {
    assert.equal((await call('POST', `/api/hikes/${hikeId}/teams/enable-all`)).status, 409, 'concept: nog niet');
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    assert.ok(repo.listTeams(hikeId).every((t) => t.disabledAt != null));
    const r = await call('POST', `/api/hikes/${hikeId}/teams/enable-all`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { aangezet: 4 });
    assert.ok(repo.listTeams(hikeId).every((t) => t.disabledAt == null && t.claimedAt == null));
    assert.deepEqual((await call('POST', `/api/hikes/${hikeId}/teams/enable-all`)).body, { aangezet: 0 });
  }));

// Ronde 2 eindreview: afronden stopt alleen de klokken van meedoende (aangezette) patrouilles.
test('afronden geeft een uitgezette patrouille geen stop-event', () =>
  withHike(async ({ call, repo, clock, hikeId, teamIds }) => {
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    for (const id of teamIds.slice(0, 2)) assert.equal((await call('POST', `/api/teams/${id}/enable`)).status, 200);
    clock.t += 1000;
    for (const id of teamIds.slice(0, 2)) assert.equal((await call('POST', `/api/teams/${id}/clock`, { action: 'start' })).status, 200);
    // Team 2 krijgt een lopende klok en wordt daarna weer uitgezet.
    assert.equal((await call('POST', `/api/teams/${teamIds[1]}/disable`)).status, 200);
    clock.t += 1000;
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
    const stops = (id) => repo.listClockEvents(id).filter((e) => e.type === 'stop').length;
    assert.equal(stops(teamIds[0]), 1);
    assert.equal(stops(teamIds[1]), 0, 'uitgezet: geen stop');
    assert.equal(stops(teamIds[2]), 0);
  }));
