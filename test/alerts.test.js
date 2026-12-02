import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertDue } from '../server/logic/alerts.js';

const M = 60000;
const base = { lastHitAt: null, alreadySentForSinceRef: 0, alertMinutes: 5, finished: false };
const started = [{ type: 'start', at: 0 }];

test('4:59 lopend -> niet due', () => {
  const r = alertDue({ ...base, clockEvents: started, now: 5 * M - 1000 });
  assert.equal(r.due, false); assert.equal(r.n, 0); assert.equal(r.refAt, 0);
});
test('5:00 -> due n=1', () => {
  assert.deepEqual(alertDue({ ...base, clockEvents: started, now: 5 * M }), { due: true, n: 1, refAt: 0 });
});
test('3 min lopen, 10 min pauze, 1 min lopen -> niet due', () => {
  const ev = [{ type: 'start', at: 0 }, { type: 'pause', at: 3 * M }, { type: 'resume', at: 13 * M }];
  const r = alertDue({ ...base, clockEvents: ev, now: 14 * M });
  assert.equal(r.due, false); assert.equal(r.n, 0);
});
test('pauze blijft niet-due ook tijdens de pauze, wel due na 5 lopende minuten', () => {
  const ev = [{ type: 'start', at: 0 }, { type: 'pause', at: 3 * M }, { type: 'resume', at: 13 * M }];
  assert.equal(alertDue({ ...base, clockEvents: ev.slice(0, 2), now: 12 * M }).due, false);
  assert.equal(alertDue({ ...base, clockEvents: ev, now: 15 * M }).due, true);
});
test('10:00 met al 1 verstuurd -> due n=2', () => {
  const r = alertDue({ ...base, clockEvents: started, alreadySentForSinceRef: 1, now: 10 * M });
  assert.equal(r.due, true); assert.equal(r.n, 2);
});
test('7:00 met al 1 verstuurd -> niet due (herhaling pas na volgende 5 min)', () => {
  assert.equal(alertDue({ ...base, clockEvents: started, alreadySentForSinceRef: 1, now: 7 * M }).due, false);
});
test('referentie = lastHitAt', () => {
  const r = alertDue({ ...base, clockEvents: started, lastHitAt: 8 * M, now: 12 * M });
  assert.deepEqual(r, { due: false, n: 0, refAt: 8 * M });
  assert.equal(alertDue({ ...base, clockEvents: started, lastHitAt: 8 * M, now: 13 * M }).due, true);
});
test('status finished -> nooit', () => {
  const ev = [{ type: 'start', at: 0 }, { type: 'stop', at: 20 * M }];
  assert.equal(alertDue({ ...base, clockEvents: ev, now: 30 * M }).due, false);
});
test('finished-vlag (laatste checkpoint gehaald) -> nooit', () => {
  assert.equal(alertDue({ ...base, clockEvents: started, finished: true, now: 30 * M }).due, false);
});
test('not_started -> nooit, n=0', () => {
  assert.deepEqual(alertDue({ ...base, clockEvents: [], now: 30 * M }), { due: false, n: 0, refAt: null });
});
test('R9: tijdens pauze nooit due, ook bij n >= 1', () => {
  const ev = [{ type: 'start', at: 0 }, { type: 'pause', at: 7 * M }];
  const r = alertDue({ ...base, clockEvents: ev, now: 20 * M });
  assert.equal(r.n, 1); assert.equal(r.due, false);
});
test('R9: alreadySentForSinceRef default 0', () => {
  const { alreadySentForSinceRef, ...rest } = base;
  assert.equal(alertDue({ ...rest, clockEvents: started, now: 5 * M }).due, true);
});
