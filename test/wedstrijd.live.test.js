// Ronde 2 Taak 16 (F18): wedstrijdmodus — /live levert wat de kaart nodig heeft, stand "x van y", gewone modus ongewijzigd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { checkpointStand, standTekst, isWedstrijd, pastBijNummer } from '../public/js/shared/stand.js';
import { sorteerTeams } from '../public/js/leiding/volgorde.js';

async function withApp(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 1_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  let token = null;
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  token = (await call('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const nieuweHike = (settings) => {
    const id = repo.createHike({ name: 'Hike', date: '2026-12-05' });
    repo.setRoute(id, [[52.2, 4.9], [52.21, 4.91]], 1500);
    repo.replaceCheckpoints(id, [0, 1, 2].map((seq) => ({ seq, lat: 52.2 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
    if (settings) repo.updateHike(id, { settings: { ...repo.getHike(id).settings, ...settings } });
    return id;
  };
  try { await fn({ call, repo, clock, nieuweHike }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('checkpointStand: alleen "hit" telt (ook handmatig); goedgekeurd overgeslagen, afgekeurd, open niet', () => {
  const teams = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
  const st = { 1: 'hit', 2: 'skipped_approved', 3: 'rejected', 4: 'skipped_open' };
  assert.deepEqual(checkpointStand(teams, (id) => st[id]), { x: 1, y: 5 });
  assert.equal(standTekst(checkpointStand(teams, (id) => st[id])), '1 van 5');
  assert.deepEqual(checkpointStand([], () => 'hit'), { x: 0, y: 0 });
  assert.deepEqual(checkpointStand(undefined, () => 'hit'), { x: 0, y: 0 });
});

test('isWedstrijd en pastBijNummer', () => {
  assert.equal(isWedstrijd({ settings: { wedstrijd: true } }), true);
  assert.equal(isWedstrijd({ settings: { wedstrijd: false } }), false);
  assert.equal(isWedstrijd({ mode: 'wedstrijd', settings: {} }), false); // geen hike.mode
  assert.equal(pastBijNummer('12', ''), true);
  assert.equal(pastBijNummer('12', ' 1 '), true);
  assert.equal(pastBijNummer('112', '12'), false);
  assert.equal(pastBijNummer('120', '12'), true);
});

test('sorteerTeams in wedstrijdmodus: numeriek, transitief, id als tiebreaker', () => {
  const hike = { settings: { wedstrijd: true } };
  const teams = [{ id: 5, name: '100' }, { id: 1, name: '9' }, { id: 2, name: 'x' }, { id: 3, name: '10' }, { id: 4, name: '9' }];
  assert.deepEqual(sorteerTeams(teams, hike).map((t) => t.id), [1, 4, 3, 5, 2]);
  // Geen hike.mode meer: alleen settings.wedstrijd telt.
  const gewoon = sorteerTeams([{ id: 2, name: '1', color: 'geel' }, { id: 1, name: '2', color: 'rood' }], { mode: 'wedstrijd', settings: {} });
  assert.deepEqual(gewoon.map((t) => t.id), [1, 2]);
});

test('/live in wedstrijdmodus: nummers, kleur geen, statussen per team (x van y met uitgezette, handmatige en goedgekeurde)', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = nieuweHike({ wedstrijd: true, afstandOverWeg: false });
  const ids = [1, 2, 3, 4, 5].map((n) => repo.createTeam({ hikeId: id, name: String(n), color: 'geen', code: `C${n}` }));
  repo.setTeamDisabled(ids[4], 1); // nummer 5 doet niet mee
  repo.updateHike(id, { status: 'active' });
  repo.insertHit({ teamId: ids[0], checkpointSeq: 0, at: 10 });
  repo.setOverride({ teamId: ids[1], checkpointSeq: 0, status: 'hit', at: 11 });
  repo.setOverride({ teamId: ids[2], checkpointSeq: 0, status: 'skipped_approved', at: 12 });
  repo.insertHit({ teamId: ids[4], checkpointSeq: 0, at: 13 }); // uitgezet: telt niet mee
  repo.insertFixes([{ hikeId: id, teamId: ids[0], lat: 52.2, lon: 4.9, accuracy: 5, ts: 900_000, receivedAt: 900_000 }]);

  const r = await call('GET', `/api/hikes/${id}/live`);
  assert.equal(r.status, 200);
  assert.equal(isWedstrijd(r.body.hike), true);
  assert.equal(r.body.checkpoints.length, 3);
  assert.deepEqual(r.body.teams.map((t) => t.name).sort(), ['1', '2', '3', '4']);
  for (const t of r.body.teams) {
    assert.equal(t.color, 'geen');
    assert.ok(Array.isArray(t.statuses) && t.statuses.length === 3);
    assert.ok('lastFix' in t && 'clock' in t && 'distanceM' in t);
  }
  const een = r.body.teams.find((t) => t.name === '1').lastFix;
  assert.deepEqual([een.lat, een.lon], [52.2, 4.9]);
  const byId = new Map(r.body.teams.map((t) => [t.id, t]));
  const stand = (seq) => checkpointStand(r.body.teams, (tid) => byId.get(tid).statuses[seq]);
  assert.deepEqual(stand(0), { x: 2, y: 4 }); // hit + handmatig hit; goedgekeurd en uitgezet niet
  assert.deepEqual(stand(1), { x: 0, y: 4 });
  // Afstand alleen GPS (afstandOverWeg uit).
  assert.ok(r.body.teams.every((t) => t.distanceSource === 'gps'));
}));

test('/live in gewone modus ongewijzigd: kleuren, geen wedstrijd', () => withApp(async ({ call, repo, nieuweHike }) => {
  const id = nieuweHike();
  repo.createTeam({ hikeId: id, name: 'Rood', color: 'rood', code: 'R1' });
  repo.createTeam({ hikeId: id, name: 'Geel', color: 'geel', code: 'G1' });
  repo.updateHike(id, { status: 'active' });
  const r = await call('GET', `/api/hikes/${id}/live`);
  assert.equal(r.status, 200);
  assert.equal(isWedstrijd(r.body.hike), false);
  assert.deepEqual(r.body.teams.map((t) => t.color), ['rood', 'geel']);
  assert.deepEqual(Object.keys(r.body).sort(), ['canUndoStop', 'checkpoints', 'hike', 'leiding', 'openAlerts', 'teams']);
}));

test('fix 1: kiesVormen — vol vanaf zoom 17, compact daaronder; botsende labels worden een stip, lagere nummers gaan voor', async () => {
  const { kiesVormen, VOL_VANAF_ZOOM } = await import('../public/js/shared/stand.js');
  const s = { x: 12, y: 100 };
  const items = [{ seq: 0, stand: s, px: 100, py: 100 }, { seq: 1, stand: s, px: 110, py: 105 }, { seq: 2, stand: s, px: 400, py: 100 }];
  assert.deepEqual(kiesVormen(items, VOL_VANAF_ZOOM), ['vol', 'stip', 'vol']);
  assert.deepEqual(kiesVormen(items, 14), ['compact', 'stip', 'compact']);
  // Compact is kleiner: 90 px uit elkaar botst vol wel, compact niet.
  const twee = [{ seq: 0, stand: s, px: 100, py: 100 }, { seq: 1, stand: s, px: 190, py: 100 }];
  assert.deepEqual(kiesVormen(twee, 18), ['vol', 'stip']);
  assert.deepEqual(kiesVormen(twee, 15), ['compact', 'compact']);
});

test('fix 1: allClockText vat samen boven 6 patrouilles; tot 6 ongewijzigd', async () => {
  const { allClockText } = await import('../public/js/leiding/panel.js');
  const naam = (id) => String(id);
  const veel = { applied: Array.from({ length: 94 }, (_, i) => i + 7), skipped: [1, 2, 3, 4, 5, 6].map((teamId) => ({ teamId, reason: 'al bezig' })) };
  assert.equal(allClockText('start', veel, naam), '94 patrouilles gestart · al bezig: 6 (1, 2, 3, …)');
  assert.equal(allClockText('start', { applied: [1, 2], skipped: [{ teamId: 3, reason: 'al bezig' }] }, naam), 'Gestart: 1, 2 · al bezig: 3');
});
