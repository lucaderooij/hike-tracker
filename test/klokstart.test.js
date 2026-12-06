// Ronde 4 Taak 1 (H1, M1): klokstart bij slechte GPS — "zeker buiten", interpoleren vanaf de laatste fix binnen de
// startcirkel (ook uit eerdere batches) en geen terugval-start zolang de patrouille net nog in de startcirkel stond.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { clockState } from '../server/logic/clock.js';
import { haversineM } from '../server/geo/geo.js';

// Rechte route noord vanaf de start S; startRadiusM 30 (standaard).
const LON = 4.95;
const S = { lat: 52.3, lon: LON };
const op = (m) => ({ lat: S.lat + m / 111_195, lon: LON });
const T0 = 9_000_000;
const fix = (m, s, accuracy = 5) => ({ ...op(m), accuracy, ts: T0 + s * 1000 });

function setup(cps = [200, 500, 800].map((m, seq) => ({ seq, ...op(m), routeDistanceM: m }))) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'Test' });
  repo.setRoute(hikeId, [[S.lat, S.lon], [op(1100).lat, LON]], 1100);
  repo.replaceCheckpoints(hikeId, cps);
  repo.setHikeStatus(hikeId, 'active');
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const clock = { t: 10_000_000 };
  const tracking = createTracking({ repo, realtime: null, now: () => clock.t });
  return { repo, hikeId, teamId, tracking, team: { role: 'team', teamId, hikeId } };
}
const startAt = (s) => clockState(s.repo.listClockEvents(s.teamId), Infinity).startedAt ?? null;
/** Geïnterpoleerd passeren van de rand 30 m tussen (d0, t0) en (d1, t1), in ms. */
const rand = (d0, t0, d1, t1) => {
  const a = haversineM(op(d0), S), b = haversineM(op(d1), S);
  return Math.round(T0 + t0 * 1000 + (t1 - t0) * 1000 * Math.min(1, Math.max(0, (30 - a) / (b - a))));
};

test('fix met accuracy 25 m op 40 m van de start start de klok niet; op 46 m wel', () => {
  const s = setup();
  s.tracking.ingest(s.team, [fix(0, 0), fix(40, 10, 25)]);
  assert.equal(startAt(s), null);
  s.tracking.ingest(s.team, [fix(46, 20, 25)]);
  assert.equal(startAt(s), rand(0, 0, 46, 20));
});

test('goede telefoon (accuracy 5) start op exact hetzelfde moment als vóór de wijziging', () => {
  const s = setup();
  s.tracking.ingest(s.team, [fix(20, 0), fix(50, 30)]);
  assert.equal(startAt(s), rand(20, 0, 50, 30));
  assert.ok(Math.abs(startAt(s) - (T0 + 10_000)) <= 1);
});

test('starttijd wordt geïnterpoleerd vanaf de laatste fix binnen de cirkel, ook als er onzekere fixes tussen zitten', () => {
  const s = setup();
  s.tracking.ingest(s.team, [fix(20, 0), fix(35, 10, 25), fix(60, 20)]);
  const st = startAt(s);
  assert.ok(st > T0 && st < T0 + 20_000);
  assert.equal(st, rand(20, 0, 60, 20));
});

test('start over twee batches geeft dezelfde tijd als in één batch', () => {
  const fixes = [fix(0, 0), fix(20, 10), fix(35, 20, 25), fix(60, 30)];
  const een = setup(); een.tracking.ingest(een.team, fixes);
  const twee = setup(); twee.tracking.ingest(twee.team, fixes.slice(0, 2)); twee.tracking.ingest(twee.team, fixes.slice(2));
  assert.ok(startAt(een) != null);
  assert.equal(startAt(twee), startAt(een));
  assert.equal(startAt(een), rand(20, 10, 60, 30));
});

test('accuracy 45 m: pas zeker buiten op > 60 m', () => {
  const s = setup();
  s.tracking.ingest(s.team, [fix(0, 0), fix(58, 20, 45)]);
  assert.equal(startAt(s), null);
  s.tracking.ingest(s.team, [fix(62, 30, 45)]);
  assert.equal(startAt(s), rand(0, 0, 62, 30));
});

test('geen terugval-start zolang de patrouille in de laatste 120 s binnen de startcirkel stond', () => {
  // Checkpoint op 35 m van de start, geraakt door een uitschieter (accuracy 25) terwijl de patrouille nog bij de start staat.
  const s = setup([{ seq: 0, ...op(35), routeDistanceM: 35 }, { seq: 1, ...op(500), routeDistanceM: 500 }]);
  s.tracking.ingest(s.team, [fix(0, 0), fix(5, 30), fix(35, 60, 25)]);
  assert.ok(s.repo.listHits(s.teamId).some((h) => h.checkpointSeq === 0), 'checkpoint 0 is geraakt');
  assert.equal(startAt(s), null);
  // Daarna loopt de patrouille echt weg: de gewone start, vanaf de laatste fix binnen de cirkel.
  s.tracking.ingest(s.team, [fix(10, 90), fix(50, 120)]);
  assert.equal(startAt(s), rand(10, 90, 50, 120));
});

test('telefoon pas onderweg aan (geen fix in de startcirkel): terugval-start zoals nu', () => {
  const s = setup();
  s.tracking.ingest(s.team, [fix(150, 0), fix(200, 60), fix(300, 120)]);
  const hit = s.repo.listHits(s.teamId).find((h) => h.checkpointSeq === 0);
  assert.ok(hit);
  assert.equal(startAt(s), hit.at);
  const log = s.repo.listLog(s.hikeId).filter((l) => l.action === 'clock.start');
  assert.equal(log.length, 1); assert.equal(log[0].detail.fallback, true);
});
