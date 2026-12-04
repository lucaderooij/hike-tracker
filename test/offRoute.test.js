import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offRouteDue } from '../server/logic/offRoute.js';
import { routeIndex } from '../server/geo/route.js';

// Rechte route langs de meridiaan; 0.00072° oost ≈ 49 m, 0.00117° ≈ 80 m op 52° NB.
const idx = routeIndex([[52, 4.9], [52.01, 4.9]]);
const M = 60000, T0 = 1_000_000;
const on = (min, acc = 5) => ({ lat: 52.001, lon: 4.9, accuracy: acc, ts: T0 + min * M });
const off = (min, acc = 5) => ({ lat: 52.001 + min / 10000, lon: 4.90117, accuracy: acc, ts: T0 + min * M });
const base = { routeIndex: idx, offRouteM: 50, offRouteMinutes: 3, maxAccuracyM: 50, alreadySent: 0 };

test('3 min op 80 m van de route -> due', () => {
  const fixes = [on(0), off(1), off(2), off(3), off(4)];
  const r = offRouteDue({ ...base, fixes, now: T0 + 4 * M });
  assert.deepEqual(r, { due: true, sinceAt: T0 + 1 * M, n: 1 });
});

test('2 min op 80 m -> niet due', () => {
  const fixes = [on(0), off(1), off(2), off(3)];
  const r = offRouteDue({ ...base, fixes, now: T0 + 3 * M });
  assert.equal(r.due, false); assert.equal(r.n, 0); assert.equal(r.sinceAt, T0 + M);
});

test('al verstuurd -> niet opnieuw; na volgende 3 min wel (n=2)', () => {
  const fixes = [on(0), off(1), off(4), off(7)];
  assert.equal(offRouteDue({ ...base, fixes, now: T0 + 5 * M, alreadySent: 1 }).due, false);
  const r = offRouteDue({ ...base, fixes, now: T0 + 7 * M, alreadySent: 1 });
  assert.equal(r.due, true); assert.equal(r.n, 2);
});

test('één onnauwkeurige uitschieter telt niet', () => {
  const fixes = [on(0), off(1, 200), on(2), on(3), on(4)];
  assert.equal(offRouteDue({ ...base, fixes, now: T0 + 5 * M }).due, false);
  // onnauwkeurige fix op de route onderbreekt een afwijking ook niet
  const f2 = [on(0), off(1), on(2, 200), off(3), off(4)];
  assert.deepEqual(offRouteDue({ ...base, fixes: f2, now: T0 + 4 * M }), { due: true, sinceAt: T0 + M, n: 1 });
});

test('terug op route -> reset', () => {
  const fixes = [on(0), off(1), off(4), on(5)];
  const r = offRouteDue({ ...base, fixes, now: T0 + 6 * M });
  assert.deepEqual(r, { due: false, sinceAt: null, n: 0 });
  const again = [...fixes, off(6), off(8)];
  const r2 = offRouteDue({ ...base, fixes: again, now: T0 + 8 * M });
  assert.equal(r2.due, false); assert.equal(r2.sinceAt, T0 + 6 * M);
});

test('geen (nauwkeurige) fixes of geen route -> niets', () => {
  assert.equal(offRouteDue({ ...base, fixes: [], now: T0 }).due, false);
  assert.equal(offRouteDue({ ...base, fixes: [off(0, 300), off(9, 300)], now: T0 + 10 * M }).due, false);
  assert.equal(offRouteDue({ ...base, routeIndex: routeIndex(null), fixes: [off(0), off(9)], now: T0 + 10 * M }).due, false);
});
