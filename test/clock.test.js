import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockState, canApply, runningMsBetween, totalWithCorrections, stoppedByLeiding } from '../server/logic/clock.js';

const S = 1000;
const ev = (type, s) => ({ type, at: s * S });

test('not_started: lege klok', () => {
  assert.deepEqual(clockState([], 100 * S), { status: 'not_started', elapsedMs: 0, pausedMs: 0, startedAt: null, finishedAt: null, startedBy: null, stoppedBy: null });
});

test('Ronde 5 Taak 3: klokbron startedBy/stoppedBy volgt de toegepaste events; hervat wist stoppedBy', () => {
  const e = [{ type: 'start', at: 0, by: 'qr' }, { type: 'start', at: 5 * S, by: 'Anna' }, { type: 'stop', at: 60 * S, by: 'auto' }];
  const s = clockState(e, 100 * S);
  assert.equal(s.startedBy, 'qr'); assert.equal(s.stoppedBy, 'auto');
  const h = clockState([...e, { type: 'resume', at: 70 * S, by: 'Anna' }], 100 * S);
  assert.equal(h.stoppedBy, null);
});

test('start → pause → resume: pauze telt niet', () => {
  const e = [ev('start', 0), ev('pause', 60), ev('resume', 120)];
  const s = clockState(e, 180 * S);
  assert.equal(s.status, 'running');
  assert.equal(s.elapsedMs, 120000);
  assert.equal(s.pausedMs, 60000);
  assert.equal(s.startedAt, 0);
  assert.equal(s.finishedAt, null);
});

test('lopende pauze: status paused, pausedMs tot nu', () => {
  const s = clockState([ev('start', 0), ev('pause', 60)], 100 * S);
  assert.equal(s.status, 'paused');
  assert.equal(s.elapsedMs, 60000);
  assert.equal(s.pausedMs, 40000);
});

test('stop vanuit running: finished, elapsed bevriest', () => {
  const e = [ev('start', 0), ev('pause', 60), ev('resume', 120), ev('stop', 200)];
  const a = clockState(e, 200 * S), b = clockState(e, 999 * S);
  assert.equal(a.status, 'finished');
  assert.equal(a.elapsedMs, 140000);
  assert.deepEqual(b, a);
  assert.equal(a.finishedAt, 200000);
});

test('stop vanuit paused: pauze tot stop telt niet', () => {
  const s = clockState([ev('start', 0), ev('pause', 60), ev('stop', 90)], 500 * S);
  assert.equal(s.status, 'finished');
  assert.equal(s.elapsedMs, 60000);
  assert.equal(s.pausedMs, 30000);
});

test('Hervat na Stop: stop teruggedraaid, gat telt mee', () => {
  const e = [ev('start', 0), ev('pause', 60), ev('resume', 120), ev('stop', 200), ev('resume', 260)];
  const s = clockState(e, 300 * S);
  assert.equal(s.status, 'running');
  assert.equal(s.elapsedMs, 240000);
  assert.equal(s.finishedAt, null);
  const f = clockState([...e, ev('stop', 400)], 500 * S);
  assert.equal(f.elapsedMs, 340000);
  assert.equal(f.finishedAt, 400000);
});

test('events worden op at gesorteerd; ongeldige events genegeerd', () => {
  const s = clockState([ev('resume', 120), ev('start', 0), ev('pause', 60), ev('pause', 70), ev('start', 80)], 180 * S);
  assert.equal(s.elapsedMs, 120000);
  assert.equal(s.startedAt, 0);
  assert.equal(clockState([ev('pause', 10)], 50 * S).status, 'not_started');
});

test('canApply: toegestane overgangen', () => {
  assert.equal(canApply([], 'start').ok, true);
  assert.equal(canApply([ev('start', 0)], 'pause').ok, true);
  assert.equal(canApply([ev('start', 0)], 'stop').ok, true);
  assert.equal(canApply([ev('start', 0), ev('pause', 1)], 'resume').ok, true);
  assert.equal(canApply([ev('start', 0), ev('pause', 1)], 'stop').ok, true);
  assert.equal(canApply([ev('start', 0), ev('stop', 1)], 'resume').ok, true);
});

test('canApply: verboden overgangen met Nederlandse fouten', () => {
  const run = [ev('start', 0)], pau = [ev('start', 0), ev('pause', 1)], fin = [ev('start', 0), ev('stop', 1)];
  for (const t of ['pause', 'resume', 'stop']) assert.deepEqual(canApply([], t), { ok: false, error: 'Klok is nog niet gestart' });
  assert.deepEqual(canApply([], 'pause'), { ok: false, error: 'Klok is nog niet gestart' });
  for (const e of [run, pau, fin]) assert.deepEqual(canApply(e, 'start'), { ok: false, error: 'Klok is al gestart' });
  assert.deepEqual(canApply(run, 'resume'), { ok: false, error: 'Klok loopt al' });
  assert.deepEqual(canApply(pau, 'pause'), { ok: false, error: 'Klok is al gepauzeerd' });
  assert.deepEqual(canApply(fin, 'pause'), { ok: false, error: 'Klok is al gestopt' });
  assert.deepEqual(canApply(fin, 'stop'), { ok: false, error: 'Klok is al gestopt' });
  assert.equal(canApply(run, 'bogus').ok, false);
});

test('runningMsBetween: pauze in venster telt niet', () => {
  const e = [ev('start', 0), ev('pause', 60), ev('resume', 120)];
  assert.equal(runningMsBetween(e, 30 * S, 150 * S), 60000);
  assert.equal(runningMsBetween(e, 70 * S, 110 * S), 0);
  assert.equal(runningMsBetween([ev('start', 0), ev('stop', 100)], 50 * S, 200 * S), 50000);
  assert.equal(runningMsBetween([ev('start', 0), ev('stop', 100), ev('resume', 150)], 50 * S, 200 * S), 150000);
  assert.equal(runningMsBetween([], 0, 100 * S), 0);
});

test('totalWithCorrections', () => {
  assert.equal(totalWithCorrections(0, [{ deltaMs: -120000 }, { deltaMs: 300000 }]), 180000);
  assert.equal(totalWithCorrections(5000, []), 5000);
});

test('R8: Hervat na Stop vanuit pauze: gat stop..resume telt als pauze', () => {
  const e = [ev('start', 0), ev('pause', 60), ev('stop', 100), ev('resume', 160)];
  const s = clockState(e, 200 * S);
  assert.equal(s.status, 'running');
  assert.equal(s.elapsedMs, 100000); // 0..60 + 160..200
  assert.equal(s.pausedMs, 100000); // 60..160
  assert.equal(s.finishedAt, null);
  assert.equal(runningMsBetween(e, 0, 200 * S), 100000);
});

test('R8: meerdere cycli stop/hervat vanuit pauze en running', () => {
  const e = [ev('start', 0), ev('pause', 10), ev('stop', 20), ev('resume', 30), ev('stop', 40),
    ev('resume', 50), ev('pause', 60), ev('stop', 70), ev('resume', 80)];
  const s = clockState(e, 100 * S);
  assert.equal(s.status, 'running');
  assert.equal(s.elapsedMs, 60000);
  assert.equal(s.pausedMs, 40000);
});

// Ronde 3 Taak 9 (G11, L9): "naar de finish" alleen na een stop door leiding (by ≠ 'auto').
test('stoppedByLeiding: alleen na een stop door leiding, niet na auto-finish of hervatten', () => {
  const by = (type, s, b) => ({ type, at: s * S, by: b });
  assert.equal(stoppedByLeiding([], 10 * S), false);
  assert.equal(stoppedByLeiding([by('start', 0, 'auto')], 10 * S), false);
  assert.equal(stoppedByLeiding([by('start', 0, 'auto'), by('stop', 5, 'auto')], 10 * S), false);
  const hand = [by('start', 0, 'auto'), by('stop', 5, 'Anna')];
  assert.equal(stoppedByLeiding(hand, 10 * S), true);
  assert.equal(stoppedByLeiding(hand, 4 * S), false, 'vóór het stopmoment telt de stop niet');
  assert.equal(stoppedByLeiding([...hand, by('resume', 8, 'Anna')], 10 * S), false);
  assert.equal(stoppedByLeiding([...hand, by('resume', 8, 'Anna')], 6 * S), true);
  assert.equal(stoppedByLeiding([...hand, by('resume', 8, 'Anna'), by('stop', 9, 'auto')], 10 * S), false);
  assert.equal(stoppedByLeiding([by('start', 0, null), by('stop', 5, null)], 10 * S), true, 'oude events zonder by tellen als handmatig');
});
