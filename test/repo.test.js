import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo, DEFAULT_SETTINGS } from '../server/db/repo.js';

function setup() {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'Test', date: '2026-12-05', createdAt: 1000 });
  return { repo, hikeId };
}

test('DEFAULT_SETTINGS values', () => {
  assert.deepEqual(DEFAULT_SETTINGS, { radiusM: 15, alertMinutes: 5, lookahead: 8, mergeM: 5, maxAccuracyM: 50, matchToleranceM: 12,
    maxSpeedMps: 3, progressSlackM: 75, progressWindowM: 40, startRadiusM: 30, offRouteM: 50, offRouteMinutes: 3,
    techniqueMarkers: false, patrolMap: true, wedstrijd: false, afstandOverWeg: true, risicoStraal: true,
    qr: { aan: false, codes: 'twee', minLooptijd: { aan: true, minuten: null }, gpsControle: { aan: true }, wisselCode: { aan: false }, leidingScant: { aan: false } },
    powerups: { opRoute: { aan: false, strafMin: 5 }, welkKruispunt: { aan: false, strafMin: 5 }, terugNaarLaatste: { aan: false, strafMin: 10 } } });
});

test('createHike uses default settings and concept status', () => {
  const { repo, hikeId } = setup();
  const h = repo.getHike(hikeId);
  assert.equal(h.status, 'concept');
  assert.equal(h.name, 'Test');
  assert.equal(h.createdAt, 1000);
  assert.deepEqual(h.settings, DEFAULT_SETTINGS);
  assert.equal(h.route, null);
  const id2 = repo.createHike({ name: 'B', date: 'x', settings: { radiusM: 20 } });
  assert.equal(repo.getHike(id2).settings.radiusM, 20);
  assert.equal(repo.getHike(id2).settings.lookahead, 8);
  assert.equal(repo.listHikes().length, 2);
});

test('second team with same color in same hike throws', () => {
  const { repo, hikeId } = setup();
  repo.createTeam({ hikeId, name: 'A', color: 'rood', code: 'AAAAAA' });
  assert.throws(() => repo.createTeam({ hikeId, name: 'B', color: 'rood', code: 'BBBBBB' }));
  assert.throws(() => repo.createTeam({ hikeId, name: 'C', color: 'roze', code: 'CCCCCC' }));
  assert.equal(repo.getTeamByCode('AAAAAA').name, 'A');
});

test('deleting a hike cascades to teams and checkpoints', () => {
  const { repo, hikeId } = setup();
  const teamId = repo.createTeam({ hikeId, name: 'A', color: 'geel', code: 'AAAAAA' });
  repo.replaceCheckpoints(hikeId, [{ seq: 1, lat: 52, lon: 4.9, routeDistanceM: 100, source: 'auto', osmNodeId: 5 }]);
  repo.insertHit({ teamId, checkpointSeq: 1, at: 5 });
  repo.deleteHike(hikeId);
  assert.equal(repo.getHike(hikeId), null);
  assert.equal(repo.listTeams(hikeId).length, 0);
  assert.equal(repo.listCheckpoints(hikeId).length, 0);
  assert.equal(repo.listHits(teamId).length, 0);
});

test('getActiveHike null without active hike', () => {
  const { repo, hikeId } = setup();
  assert.equal(repo.getActiveHike(), null);
  repo.setHikeStatus(hikeId, 'active', 10);
  assert.equal(repo.getActiveHike().id, hikeId);
  repo.setHikeStatus(hikeId, 'finished', 20);
  assert.equal(repo.getHike(hikeId).finishedAt, 20);
  assert.equal(repo.getActiveHike(), null);
});

test('fixes returned in ts order; lastFix highest ts', () => {
  const { repo, hikeId } = setup();
  const teamId = repo.createTeam({ hikeId, name: 'A', color: 'blauw', code: 'AAAAAA' });
  repo.insertFixes([
    { hikeId, teamId, lat: 1, lon: 1, accuracy: 5, ts: 300, receivedAt: 301 },
    { hikeId, teamId, lat: 2, lon: 2, accuracy: 5, ts: 100, receivedAt: 301 },
    { hikeId, leidingName: 'Jan', lat: 3, lon: 3, accuracy: 5, ts: 200, receivedAt: 301 },
  ]);
  assert.deepEqual(repo.listFixes({ hikeId }).map((f) => f.ts), [100, 200, 300]);
  assert.deepEqual(repo.listFixes({ hikeId, teamId }).map((f) => f.ts), [100, 300]);
  assert.deepEqual(repo.listFixes({ hikeId, since: 150 }).map((f) => f.ts), [200, 300]);
  assert.equal(repo.lastFix(teamId).ts, 300);
});

test('overrides, clock, corrections, alerts, log', () => {
  const { repo, hikeId } = setup();
  const teamId = repo.createTeam({ hikeId, name: 'A', color: 'groen', code: 'AAAAAA' });
  repo.setOverride({ teamId, checkpointSeq: 2, status: 'skipped_open', by: 'sys', at: 1 });
  repo.setOverride({ teamId, checkpointSeq: 2, status: 'skipped_approved', by: 'Jan', at: 2 });
  assert.equal(repo.listOverrides(teamId).length, 1);
  assert.equal(repo.listOverrides(teamId)[0].status, 'skipped_approved');
  repo.insertClockEvent({ teamId, type: 'start', at: 5, by: 'Jan' });
  assert.equal(repo.listClockEvents(teamId)[0].type, 'start');
  const cid = repo.insertCorrection({ teamId, deltaMs: 60000, reason: 'x', by: 'Jan', at: 6 });
  assert.equal(repo.listCorrections(teamId)[0].deltaMs, 60000);
  repo.deleteCorrection(cid);
  assert.equal(repo.listCorrections(teamId).length, 0);
  const aid = repo.insertAlert({ teamId, refAt: 1, n: 1, createdAt: 7 });
  assert.equal(repo.listAlerts(hikeId, { open: true }).length, 1);
  repo.dismissAlert(aid, 'Jan', 8);
  assert.equal(repo.listAlerts(hikeId, { open: true }).length, 0);
  assert.equal(repo.listAlerts(hikeId).length, 1);
  repo.log(hikeId, 'Jan', 'test', { a: 1 });
  assert.deepEqual(repo.listLog(hikeId)[0].detail, { a: 1 });
});

test('R10: updateHike skips undefined keys and ignores status/finishedAt', () => {
  const { repo, hikeId } = setup();
  repo.updateHike(hikeId, { name: undefined, date: '2027-01-01', status: 'active', finishedAt: 5 });
  const h = repo.getHike(hikeId);
  assert.equal(h.name, 'Test');
  assert.equal(h.date, '2027-01-01');
  assert.equal(h.status, 'concept');
  assert.equal(h.finishedAt, null);
});

test('R10: transaction nests; inner failure rolls back everything when outer rethrows', () => {
  const { repo, hikeId } = setup();
  assert.equal(repo.transaction(() => repo.transaction(() => 7)), 7);
  assert.throws(() => repo.transaction(() => {
    repo.updateHike(hikeId, { name: 'X' });
    repo.replaceCheckpoints(hikeId, [{ seq: 1, lat: 1, lon: 1 }]);
    throw new Error('boom');
  }), /boom/);
  assert.equal(repo.getHike(hikeId).name, 'Test');
  assert.equal(repo.listCheckpoints(hikeId).length, 0);
});

test('R10: at most one active hike (unique index)', () => {
  const { repo, hikeId } = setup();
  const b = repo.createHike({ name: 'B' });
  repo.setHikeStatus(hikeId, 'active');
  assert.throws(() => repo.setHikeStatus(b, 'active'));
  repo.setHikeStatus(b, 'finished', 9);
  assert.equal(repo.getHike(b).status, 'finished');
});

test('R10: inner transaction throws, outer catches and commits', () => {
  const { repo, hikeId } = setup();
  repo.transaction(() => {
    repo.updateHike(hikeId, { name: 'Buiten' });
    try {
      repo.transaction(() => { repo.updateHike(hikeId, { date: 'binnen' }); throw new Error('x'); });
    } catch { /* bewust */ }
  });
  assert.equal(repo.getHike(hikeId).name, 'Buiten');
  assert.equal(repo.getHike(hikeId).date, '2026-12-05');
  assert.equal(repo.transaction(() => repo.transaction(() => 1)), 1);
});

test('migrate: oud schema zonder alerts.kind krijgt kolom met no_checkpoint; twee keer migreren is veilig', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const { migrate } = await import('../server/db/index.js');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8'));
  // Oud schema: alerts zonder kind (schema.sql zelf blijft het oude schema; kolommen komen via migrate).
  assert.equal(db.prepare('PRAGMA table_info(alerts)').all().some((c) => c.name === 'kind'), false);
  db.exec(`INSERT INTO hikes (id, name, date, status, settings_json, created_at) VALUES (1, 'H', 'd', 'concept', '{}', 1);
    INSERT INTO teams (id, hike_id, name, color, code) VALUES (1, 1, 'Rood', 'rood', 'AAAAAA');
    INSERT INTO alerts (team_id, ref_at, n, created_at) VALUES (1, 5, 1, 10);`);
  migrate(db);
  migrate(db);
  assert.equal(db.prepare('PRAGMA table_info(alerts)').all().filter((c) => c.name === 'kind').length, 1);
  const repo = createRepo(db);
  assert.equal(repo.listAlerts(1)[0].kind, 'no_checkpoint');
  repo.insertAlert({ teamId: 1, refAt: 5, n: 3, createdAt: 20, kind: 'off_route' });
  assert.equal(repo.maxAlertN(1, 5), 1);
  assert.equal(repo.maxAlertN(1, 5, 'off_route'), 3);
});

test('openDb migreert: nieuwe database heeft alerts.kind', () => {
  const repo = createRepo(openDb(':memory:'));
  const h = repo.createHike({ name: 'x' });
  const t = repo.createTeam({ hikeId: h, name: 'R', color: 'rood', code: 'BBBBBB' });
  repo.insertAlert({ teamId: t, refAt: 1, n: 1, createdAt: 2 });
  assert.equal(repo.listAlerts(h)[0].kind, 'no_checkpoint');
});

test('contacts: team-contacten nieuwste eerst, zelfde telefoon werkt bij; leidingcontact los van hike', () => {
  const repo = createRepo(openDb(':memory:'));
  const h = repo.createHike({ name: 'x' });
  const t = repo.createTeam({ hikeId: h, name: 'R', color: 'rood', code: 'CCCCCC' });
  const a = repo.upsertContact({ hikeId: h, teamId: t, name: 'Piet', phone: '+31611111111', at: 10 });
  const b = repo.upsertContact({ hikeId: h, teamId: t, name: 'Klaas', phone: '+31622222222', at: 20 });
  assert.notEqual(a, b);
  assert.deepEqual(repo.contactsForTeam(t), [
    { name: 'Klaas', phone: '+31622222222', updatedAt: 20 }, { name: 'Piet', phone: '+31611111111', updatedAt: 10 }]);
  assert.equal(repo.upsertContact({ hikeId: h, teamId: t, name: 'Pieter', phone: '+31611111111', at: 30 }), a);
  assert.deepEqual(repo.contactsForTeam(t).map((c) => c.name), ['Pieter', 'Klaas']);
  assert.deepEqual(repo.getContact(a), { name: 'Pieter', phone: '+31611111111' });
  assert.equal(repo.getContact(9999), null);
  assert.equal(repo.contactForLeiding('Anna'), null);
  repo.upsertContact({ hikeId: null, leidingName: 'Anna', name: 'Anna', phone: '+31633333333', at: 5 });
  repo.upsertContact({ hikeId: h, leidingName: 'Anna', name: 'Anna', phone: '+31644444444', at: 6 });
  assert.deepEqual(repo.contactForLeiding('Anna'), { name: 'Anna', phone: '+31644444444' });
  assert.deepEqual(repo.contactsForTeam(t).length, 2);
  repo.deleteTeam(t);
  assert.deepEqual(repo.contactsForTeam(t), []);
});

test('Ronde 2 Taak 16: listFixes per team gebruikt de team-index (niet de hike-index met 200 000 fixes)', () => {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'Groot' });
  const teamId = repo.createTeam({ hikeId, name: '1', color: 'geen', code: 'AAAAAA' });
  const sqls = [];
  const prepare = db.prepare.bind(db);
  db.prepare = (sql) => { sqls.push(sql); return prepare(sql); };
  repo.listFixes({ hikeId, teamId });
  repo.listFixes({ hikeId, teamId, since: 5 });
  db.prepare = prepare;
  for (const sql of sqls.filter((s) => s.includes('FROM fixes'))) {
    const args = [hikeId, teamId, 5].slice(0, sql.split('?').length - 1);
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => r.detail).join(' ');
    assert.match(plan, /fixes_team_ts/, plan);
  }
});

test('Ronde 2 Taak 16: laatste fix per leiding via de gedeeltelijke index fixes_leiding_ts', () => {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'Groot' });
  repo.insertFixes([{ hikeId, leidingName: 'Anna', lat: 52, lon: 4.9, accuracy: 5, ts: 1 }, { hikeId, leidingName: 'Anna', lat: 52.1, lon: 4.9, accuracy: 5, ts: 2 }]);
  const sqls = [];
  const prepare = db.prepare.bind(db);
  db.prepare = (sql) => { sqls.push(sql); return prepare(sql); };
  const uit = repo.lastFixesByLeiding(hikeId);
  db.prepare = prepare;
  assert.deepEqual(uit.map((f) => [f.leidingName, f.ts]), [['Anna', 2]]);
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${sqls.find((x) => x.includes('FROM fixes'))}`).all(hikeId).map((r) => r.detail).join(' ');
  assert.match(plan, /fixes_leiding_ts/, plan);
  assert.doesNotMatch(plan, /fixes_hike_ts/, plan);
});
