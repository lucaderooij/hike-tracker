// Ronde 2 Taak 8: een afgeronde (gearchiveerde) hike is alleen-lezen. Elk wijzigend endpoint geeft 409.
// Taak 11 (power-ups) en Taak 13 (chat) voegen hun eigen endpoints toe aan WIJZIGENDE_ENDPOINTS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

/**
 * Eén lijst met alle wijzigende endpoints die op een hike betrekking hebben.
 * Elk item: [omschrijving, methode, pad(ids), body?, verwachte status (standaard 409), rol ('leiding' standaard of 'team')].
 * Rol 'team' gebruikt een teamtoken dat vóór het afronden is uitgegeven.
 * `ids` = { hikeId, teamId, cpId, correctionId, alertId }.
 */
export const WIJZIGENDE_ENDPOINTS = [
  ['instellingen', 'PATCH', (i) => `/api/hikes/${i.hikeId}`, { settings: { radiusM: 20 } }],
  ['naam/datum', 'PATCH', (i) => `/api/hikes/${i.hikeId}`, { name: 'Nieuw', date: '2027-01-01' }],
  ['activeren', 'POST', (i) => `/api/hikes/${i.hikeId}/activate`],
  ['afronden', 'POST', (i) => `/api/hikes/${i.hikeId}/finish`],
  ['route/GPX', 'POST', (i) => `/api/hikes/${i.hikeId}/gpx`, '<gpx/>'],
  ['checkpoints berekenen', 'POST', (i) => `/api/hikes/${i.hikeId}/checkpoints/compute`],
  ['checkpoint toevoegen', 'POST', (i) => `/api/hikes/${i.hikeId}/checkpoints`, { lat: 52.2, lon: 4.9 }],
  ['checkpoint verplaatsen', 'PATCH', (i) => `/api/checkpoints/${i.cpId}`, { lat: 52.2001, lon: 4.9001 }],
  ['techniek-label', 'PATCH', (i) => `/api/checkpoints/${i.cpId}`, { techniqueLabel: 'Kompas' }],
  ['checkpoint verwijderen', 'DELETE', (i) => `/api/checkpoints/${i.cpId}`],
  ['team toevoegen', 'POST', (i) => `/api/hikes/${i.hikeId}/teams`, { name: 'Geel', color: 'geel' }],
  ['patrouilles toevoegen (wedstrijd)', 'POST', (i) => `/api/hikes/${i.hikeId}/teams/bulk`, { aantal: 2, vanNummer: 1 }],
  ['team hernoemen', 'PATCH', (i) => `/api/teams/${i.teamId}`, { name: 'Anders' }],
  ['team verwijderen', 'DELETE', (i) => `/api/teams/${i.teamId}`],
  ['nieuwe teamcode', 'POST', (i) => `/api/teams/${i.teamId}/new-code`],
  ['team aanzetten', 'POST', (i) => `/api/teams/${i.teamId}/enable`],
  ['alle teams aanzetten', 'POST', (i) => `/api/hikes/${i.hikeId}/teams/enable-all`],
  ['team uitzetten', 'POST', (i) => `/api/teams/${i.teamId}/disable`],
  ['klok team', 'POST', (i) => `/api/teams/${i.teamId}/clock`, { action: 'start' }],
  ['klok alle', 'POST', (i) => `/api/hikes/${i.hikeId}/clock`, { action: 'stop' }],
  ['klok undo_stop', 'POST', (i) => `/api/hikes/${i.hikeId}/clock`, { action: 'undo_stop' }],
  ['correctie toevoegen', 'POST', (i) => `/api/teams/${i.teamId}/corrections`, { deltaSeconds: 60, reason: 'Straf' }],
  ['correctie verwijderen', 'DELETE', (i) => `/api/corrections/${i.correctionId}`],
  ['override', 'PUT', (i) => `/api/teams/${i.teamId}/checkpoints/1`, { status: 'skipped_approved' }],
  ['melding afhandelen', 'POST', (i) => `/api/alerts/${i.alertId}/dismiss`],
  // Heropenen bestaat niet meer (Taak 8): het endpoint is weg.
  ['heropenen', 'POST', (i) => `/api/hikes/${i.hikeId}/reopen`, undefined, 404],
  // Schrijfroutes met een teamtoken: de hike is niet meer actief → 403.
  ['locaties (team)', 'POST', () => '/api/locations', { fixes: [{ lat: 52.2, lon: 4.9, accuracy: 5, ts: 1_000_000 }] }, 403, 'team'],
  ['contact (team)', 'POST', () => '/api/auth/contact', { name: 'Piet', phone: '0611111111' }, 403, 'team'],
  // Ronde 2 Taak 11: power-up kopen. checkActiveTeam weigert een teamtoken op een niet-actieve hike al met 403 (zie DECISIONS);
  // waar het om gaat: er komt geen correctie bij (snapshot hieronder).
  ['power-up (team)', 'POST', () => '/api/patrol/powerups/opRoute', {}, 403, 'team'],
  // Ronde 2 Taak 13: chatbericht sturen (leiding).
  ['chatbericht', 'POST', (i) => `/api/hikes/${i.hikeId}/messages`, { aan: { soort: 'iedereen' }, tekst: 'Hoi' }],
  ['inloggen (team)', 'POST', () => '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' }, 403, 'team'],
];

async function withFinishedHike(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const tokens = { leiding: login.token };
  const call = async (method, path, body, rol = 'leiding') => {
    const isText = typeof body === 'string';
    const r = await fetch(base + path, { method, headers: { 'content-type': isText ? 'application/gpx+xml' : 'application/json',
      authorization: `Bearer ${tokens[rol]}` }, body: body === undefined ? undefined : isText ? body : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  const hikeId = repo.createHike({ name: 'Archief', date: '2026-12-03' });
  repo.setRoute(hikeId, [[52.2, 4.9], [52.21, 4.91]], 1500);
  repo.replaceCheckpoints(hikeId, [0, 1, 2].map((seq) => ({ seq, lat: 52.2 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  // Ronde 2 Taak 9: aanmelden vóór activeren (anders zet activeren het team uit).
  const tl = await call('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' });
  assert.equal(tl.status, 200); tokens.team = tl.body.token;
  assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' })).status, 200);
  clock.t += 10_000;
  assert.equal((await call('POST', `/api/hikes/${hikeId}/clock`, { action: 'stop' })).status, 200);
  const correctionId = (await call('POST', `/api/teams/${teamId}/corrections`, { deltaSeconds: 30, reason: 'x' })).body.id;
  const alertId = repo.insertAlert({ teamId, refAt: clock.t, n: 1, createdAt: clock.t });
  assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
  const cpId = repo.listCheckpoints(hikeId)[1].id;
  try { await fn({ call, repo, clock, ids: { hikeId, teamId, cpId, correctionId, alertId } }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('afgeronde hike: elk wijzigend endpoint geeft 409 en er verandert niets', () => withFinishedHike(async ({ call, repo, ids }) => {
  const snapshot = () => JSON.stringify({
    hike: repo.getHike(ids.hikeId), cps: repo.listCheckpoints(ids.hikeId), teams: repo.listTeams(ids.hikeId),
    clock: repo.listClockEvents(ids.teamId), corr: repo.listCorrections(ids.teamId), ov: repo.listOverrides(ids.teamId),
    alerts: repo.listAlerts(ids.hikeId), fixes: repo.listFixes({ hikeId: ids.hikeId }),
    contacts: repo.contactsForTeam(ids.teamId),
  });
  const before = snapshot();
  for (const [naam, method, path, body, expect = 409, rol = 'leiding'] of WIJZIGENDE_ENDPOINTS) {
    const r = await call(method, path(ids), body, rol);
    assert.equal(r.status, expect, `${naam}: ${method} ${path(ids)} gaf ${r.status} ${JSON.stringify(r.body)}`);
    if (expect === 409) assert.ok(typeof r.body?.error === 'string' && r.body.error.length, `${naam}: foutmelding`);
  }
  assert.equal(snapshot(), before);
}));

test('afgeronde hike: kortere melding "kan niet meer worden gewijzigd" bij instellingen en correcties', () =>
  withFinishedHike(async ({ call, ids }) => {
    const r = await call('PATCH', `/api/hikes/${ids.hikeId}`, { name: 'x' });
    assert.deepEqual(r.body, { error: 'Deze hike is afgerond en kan niet meer worden gewijzigd.' });
    const c = await call('POST', `/api/teams/${ids.teamId}/corrections`, { deltaSeconds: 5, reason: 'y' });
    assert.deepEqual(c.body, { error: 'Deze hike is afgerond en kan niet meer worden gewijzigd.' });
  }));

test('afgeronde hike: lezen en verwijderen mag wel', () => withFinishedHike(async ({ call, ids }) => {
  assert.equal((await call('GET', `/api/hikes/${ids.hikeId}`)).status, 200);
  assert.equal((await call('GET', `/api/hikes/${ids.hikeId}/results`)).status, 200);
  assert.equal((await call('DELETE', `/api/hikes/${ids.hikeId}`)).status, 200);
  assert.equal((await call('GET', `/api/hikes/${ids.hikeId}`)).status, 404);
}));
