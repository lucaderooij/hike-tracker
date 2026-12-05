import { test } from 'node:test';
import assert from 'node:assert/strict';
import { straalVoor, extraStraal, matchTolVoor, vanRoute, routeStatus, A_REF_M, R_MAX_M } from '../server/logic/adaptief.js';

const S = { radiusM: 15, matchToleranceM: 12, offRouteM: 50, maxAccuracyM: 50 };
const AAN = { ...S, gpsAdaptief: true };

test('uit of ontbrekende accuracy: exact de vaste waarden', () => {
  for (const a of [undefined, null, 0, 5, 25, 49, 80]) {
    assert.equal(straalVoor(a, S), 15);
    assert.equal(matchTolVoor(a, S), 24);
    assert.equal(vanRoute(60, a, S), true);
    assert.equal(vanRoute(50, a, S), false);
  }
  assert.equal(straalVoor(undefined, AAN), 15);
  assert.equal(straalVoor(null, AAN), 15);
  assert.equal(matchTolVoor(null, AAN), 24);
  assert.equal(vanRoute(60, null, AAN), true);
});

test('straal: grenzen, a = 0, monotoon, nooit boven rMax', () => {
  assert.equal(A_REF_M, 10); assert.equal(R_MAX_M, 25);
  assert.equal(straalVoor(0, AAN), 15);
  assert.equal(straalVoor(10, AAN), 15);
  assert.equal(straalVoor(18, AAN), 23);
  assert.equal(straalVoor(20, AAN), 25);
  assert.equal(straalVoor(25, AAN), 25);
  assert.equal(straalVoor(45, AAN), 25);
  assert.equal(straalVoor(10, { ...AAN, radiusM: 10 }), 10);
  assert.equal(straalVoor(40, { ...AAN, radiusM: 10 }), 20); // 2×radiusM < 30
  assert.equal(straalVoor(40, { ...AAN, radiusM: 40 }), 40); // radiusM boven 25: adaptief voegt niets toe
  assert.equal(straalVoor(40, { ...AAN, radiusM: 25 }), 25);
  let vorige = 0;
  for (let a = 0; a <= 60; a++) { const r = straalVoor(a, AAN); assert.ok(r >= vorige && r >= 15 && r <= 25); vorige = r; }
  assert.equal(extraStraal(25, AAN), 10);
  assert.equal(extraStraal(25, S), 0);
});

test('a > maxAccuracyM: zelfde formule (fix telt elders toch niet)', () => {
  assert.equal(straalVoor(80, AAN), 25);
});

test('routematch: tussen 2×tol en 3×tol', () => {
  assert.equal(matchTolVoor(0, AAN), 24);
  assert.equal(matchTolVoor(12, AAN), 24);
  assert.equal(matchTolVoor(20, AAN), 32);
  assert.equal(matchTolVoor(30, AAN), 36);
  assert.equal(matchTolVoor(100, AAN), 36);
});

test('van de route: afstand − a > offRouteM', () => {
  assert.equal(vanRoute(60, 30, AAN), false);
  assert.equal(vanRoute(60, 5, AAN), true);
  assert.equal(vanRoute(55, 5, AAN), false);
  assert.equal(vanRoute(51, 0, AAN), true);
});

test('routeStatus: aan geeft "onzeker" als afstand > offRouteM maar afstand − a ≤ offRouteM; uit nooit', () => {
  assert.equal(routeStatus(60, 30, AAN), 'onzeker');
  assert.equal(routeStatus(60, 5, AAN), 'van');
  assert.equal(routeStatus(40, 30, AAN), 'op');
  assert.equal(routeStatus(50, 30, AAN), 'op');
  assert.equal(routeStatus(60, 30, S), 'van');
  assert.equal(routeStatus(40, 30, S), 'op');
  assert.equal(routeStatus(60, null, AAN), 'van');
});
