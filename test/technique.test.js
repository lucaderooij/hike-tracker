import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techniqueCompletions } from '../server/logic/technique.js';

// 10 checkpoints; E = seq 7 is het einde van de "Kompasroute" (segment 0..6, venster 4,5,6).
const cps = (labels = { 7: 'Kompasroute' }) => Array.from({ length: 10 }, (_, seq) => ({ seq, techniqueLabel: labels[seq] ?? null }));
const MIN = 60_000;
let id = 0;
const hits = (...pairs) => pairs.map(([checkpointSeq, at]) => ({ id: ++id, checkpointSeq, at }));
const run = (h, { overrides = [], checkpoints = cps() } = {}) => techniqueCompletions({ hits: h, overrides, checkpoints });

test('E−3, E−2, E−1, E in volgorde → markering met tijd van de hit op E', () => {
  assert.deepEqual(run(hits([4, 1], [5, 2], [6, 3], [7, 4])), [{ seq: 7, label: 'Kompasroute', at: 4 }]);
});
test('geen tijdslimiet: E−2, E−1, E met 40 min ertussen → markering', () => {
  assert.equal(run(hits([5, 0], [6, 40 * MIN], [7, 80 * MIN])).length, 1);
});
test('E−2 overgeslagen: E−3, E−1, E → markering', () => {
  assert.equal(run(hits([4, 1], [6, 2], [7, 3])).length, 1);
});
test('alleen E (van buiten de route binnengekomen) → geen', () => {
  assert.deepEqual(run(hits([7, 1])), []);
});
test('ook eerdere hits buiten het venster helpen niet: 0..3 dan E → geen', () => {
  assert.deepEqual(run(hits([0, 1], [1, 2], [2, 3], [3, 4], [7, 5])), []);
});
test('alleen E−1 dan E → geen (1 van 3)', () => {
  assert.deepEqual(run(hits([6, 1], [7, 2])), []);
});
test('E−3, E−2, hit op een ver checkpoint, dan E → geen', () => {
  assert.deepEqual(run(hits([4, 1], [5, 2], [9, 3], [7, 4])), []);
});
test('venster in dalende volgorde gehaald → geen', () => {
  assert.deepEqual(run(hits([6, 1], [5, 2], [7, 3])), []);
});
test('techniek van 2 kruispunten (vorige techniek eindigt op 4): beide gehaald → wel, één → geen', () => {
  const c = cps({ 4: 'Strippenkaart', 7: 'Kompasroute' });
  // segment Kompasroute = 5, 6
  assert.deepEqual(run(hits([5, 1], [6, 2], [7, 3]), { checkpoints: c }).map((x) => x.seq), [7]);
  assert.deepEqual(run(hits([6, 2], [7, 3]), { checkpoints: c }), []);
  assert.deepEqual(run(hits([5, 2], [7, 3]), { checkpoints: c }), []);
});
test('override hit op E → wel, met tijd van de override; andere overrides tellen niet mee', () => {
  assert.deepEqual(run([], { overrides: [{ checkpointSeq: 7, status: 'hit', at: 9 }] }), [{ seq: 7, label: 'Kompasroute', at: 9 }]);
  assert.deepEqual(run(hits([6, 1], [7, 2]), { overrides: [{ checkpointSeq: 5, status: 'hit', at: 1 }] }), []);
  assert.deepEqual(run([], { overrides: [{ checkpointSeq: 7, status: 'missed', at: 9 }] }), []);
});
test('label op eerste checkpoint: alleen via override', () => {
  const c = cps({ 0: 'X' });
  assert.deepEqual(run(hits([0, 1])), [], 'geen label op 0 in standaardset');
  assert.deepEqual(run(hits([0, 1]), { checkpoints: c }), []);
  assert.equal(run([], { checkpoints: c, overrides: [{ checkpointSeq: 0, status: 'hit', at: 1 }] }).length, 1);
});
test('meerdere technieken worden los beoordeeld', () => {
  const c = cps({ 3: 'A', 7: 'B' });
  const r = run(hits([0, 1], [1, 2], [2, 3], [3, 4], [7, 5]), { checkpoints: c });
  assert.deepEqual(r.map((x) => x.label), ['A']);
});

test('fix round: twee vensterhits uit één fix (zelfde at), dan E → geen markering', () => {
  assert.deepEqual(run(hits([5, 2], [6, 2], [7, 3])), []);
  assert.equal(run(hits([5, 1], [6, 2], [7, 3])).length, 1);
});
test('fix round: korte techniek van 2 — beide in één fix → geen', () => {
  const c = cps({ 4: 'A', 7: 'Kompasroute' });
  assert.deepEqual(run(hits([5, 2], [6, 2], [7, 3]), { checkpoints: c }), []);
});
test("fix round: 'missed'-override op E onderdrukt de markering", () => {
  assert.deepEqual(run(hits([4, 1], [5, 2], [6, 3], [7, 4]), { overrides: [{ checkpointSeq: 7, status: 'missed', at: 9 }] }), []);
});
test("fix round: 'missed'-override op een vensterkruispunt telt niet mee", () => {
  const ov = [{ checkpointSeq: 5, status: 'missed', at: 9 }];
  assert.deepEqual(run(hits([5, 1], [6, 2], [7, 3]), { overrides: ov }), []);
  assert.equal(run(hits([4, 1], [5, 2], [6, 3], [7, 4]), { overrides: [{ checkpointSeq: 4, status: 'missed', at: 9 }] }).length, 1,
    'missed op E−3: 4 telt niet, maar 5 en 6 vlak vóór E zijn nog steeds 2 van 3');
  const two = [{ checkpointSeq: 5, status: 'missed', at: 9 }, { checkpointSeq: 6, status: 'missed', at: 9 }];
  assert.deepEqual(run(hits([4, 1], [5, 2], [6, 3], [7, 4]), { overrides: two }), [], 'eis blijft 2 van 3, niet 1 van 1');
});
