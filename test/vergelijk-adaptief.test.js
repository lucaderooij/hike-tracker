// Opdracht E (na ronde 3): hulpfuncties van scripts/vergelijk-adaptief.js (grondwaarheid, tijdlijn, toeval).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng, lijn, waarheid, tijdlijn, pct, ruis, basisConstanten } from '../scripts/vergelijk-adaptief.js';

test('rng is deterministisch per sleutel', () => {
  const a = rng('x', 1), b = rng('x', 1), c = rng('x', 2);
  const ra = [a.u(), a.u()], rb = [b.u(), b.u()];
  assert.deepEqual(ra, rb);
  assert.notDeepEqual(ra, [c.u(), c.u()]);
});

test('waarheid: gepasseerd ≤ 10 m, niet > 30 m, daartussen onbeslist; volgorde bij een lus', () => {
  const pad = lijn([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  const w = waarheid(pad, [{ x: 20, y: 5 }, { x: 50, y: 20 }, { x: 80, y: 40 }]);
  assert.deepEqual(w.map((x) => x.status), ['gepasseerd', 'onbeslist', 'niet']);
  assert.equal(w[0].sPass, 20);
  // heen en terug: checkpoint op 30 m wordt na een checkpoint op 90 m in de terugweg gepasseerd
  const lus = lijn([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }]);
  const v = waarheid(lus, [{ x: 90, y: 0 }, { x: 30, y: 0 }]);
  assert.equal(v[1].status, 'gepasseerd');
  assert.equal(v[1].sPass, 170);
});

test('tijdlijn: stop houdt de positie vast, tAt/sAt zijn elkaars inverse', () => {
  const tl = tijdlijn(100, rng('t'), { stops: [{ s: 50, dur: 30 }] });
  const t50 = tl.tAt(50);
  assert.ok(Math.abs(tl.sAt(t50 + 10) - tl.sAt(t50 + 20)) < 1e-9);
  assert.ok(Math.abs(tl.sAt(tl.tAt(80)) - 80) < 2);
  assert.equal(tl.S.at(-1), 100);
});

test('pct en ruis: G7 meldt altijd 4 m, G8 soms null', () => {
  assert.equal(pct([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(pct([], 0.5), null);
  const g7 = ruis('G7', rng('g7')); assert.equal(g7(5).a, 4);
  const g8 = ruis('G8', rng('g8')); const as = Array.from({ length: 200 }, () => g8(5).a);
  assert.ok(as.some((a) => a == null) && as.some((a) => a != null));
});

test('basisConstanten leest de constanten uit adaptief.js', () => {
  const b = basisConstanten();
  for (const k of ['aRef', 'k', 'rMax', 'mMax']) assert.ok(Number.isFinite(b[k]), k);
});
