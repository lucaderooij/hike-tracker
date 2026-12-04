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
    maxSpeedMps: 3, progressSlackM: 75, progressWindowM: 40, startRadiusM: 30 });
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
  assert.throws(() => repo.createTeam({ hikeId, name: 'C', color: 'paars', code: 'CCCCCC' }));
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
