// Ronde 6 Taak 7 (J16): stand per patrouille bij een post — Nu hier, Geweest of Nog niet geweest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postStanden, NU_HIER_MAX_MIN } from '../server/logic/postStand.js';

const CP = { id: 10, seq: 2 };
const M = 60_000;
const b = (teamId, checkpointId, soort, at, reden = 'gps') => ({ teamId, checkpointId, soort, at, reden });
const stand = (o) => postStanden({ cp: CP, teams: [{ id: 1 }], bezoeken: [], hits: new Map(), pauzeCp: new Map(), t: 100 * M, ...o }).get(1);

test('geen bezoek → Nog niet geweest', () => assert.equal(stand({}).stand, 'nog_niet'));

test('open bezoek, recent → Nu hier', () => {
  const s = stand({ bezoeken: [b(1, 10, 'aan', 95 * M)] });
  assert.deepEqual(s, { stand: 'nu_hier', sinds: 95 * M, tijd: 95 * M });
});

test('afgemeld → Geweest met tijd van aanmelden', () => {
  const s = stand({ bezoeken: [b(1, 10, 'aan', 80 * M), b(1, 10, 'af', 85 * M, 'weg')] });
  assert.equal(s.stand, 'geweest'); assert.equal(s.tijd, 80 * M);
});

test('QR zonder GPS: open bezoek vervalt na de tijdsgrens', () => {
  const s = stand({ bezoeken: [b(1, 10, 'aan', (100 - NU_HIER_MAX_MIN - 1) * M, 'qr')] });
  assert.equal(s.stand, 'geweest');
});

test('open bezoek vervalt bij een nieuwer bezoek elders of een later checkpoint', () => {
  assert.equal(stand({ bezoeken: [b(1, 10, 'aan', 95 * M, 'qr'), b(1, 11, 'aan', 97 * M)] }).stand, 'geweest');
  assert.equal(stand({ bezoeken: [b(1, 10, 'aan', 95 * M, 'qr')], hits: new Map([[1, [{ checkpointSeq: 3, at: 96 * M }]]]) }).stand, 'geweest');
  assert.equal(stand({ bezoeken: [b(1, 10, 'aan', 95 * M, 'qr')], pauzeCp: new Map([[1, 11]]) }).stand, 'geweest');
  // een checkpoint vóór de post telt niet
  assert.equal(stand({ bezoeken: [b(1, 10, 'aan', 95 * M, 'qr')], hits: new Map([[1, [{ checkpointSeq: 1, at: 96 * M }]]]) }).stand, 'nu_hier');
});

test('pauze bij deze post → Nu hier, ook na de tijdsgrens', () => {
  const s = stand({ bezoeken: [b(1, 10, 'aan', 30 * M, 'qr')], pauzeCp: new Map([[1, 10]]) });
  assert.equal(s.stand, 'nu_hier');
});

test('checkpoint van de post gehaald zonder bezoek → Geweest', () => {
  const s = stand({ hits: new Map([[1, [{ checkpointSeq: 2, at: 50 * M }]]]) });
  assert.deepEqual(s, { stand: 'geweest', sinds: null, tijd: 50 * M });
});

test('eindreview M-e: override "Post bezocht" (hit) → Geweest; override afgewezen → Nog niet geweest (zoals bezochtOp)', () => {
  const hit = stand({ overrides: new Map([[1, [{ checkpointSeq: 2, status: 'hit', at: 90 * M }]]]) });
  assert.equal(hit.stand, 'geweest'); assert.equal(hit.tijd, 90 * M);
  const afg = stand({ bezoeken: [b(1, 10, 'aan', 80 * M), b(1, 10, 'af', 85 * M, 'weg')],
    overrides: new Map([[1, [{ checkpointSeq: 2, status: 'rejected', at: 90 * M }]]]) });
  assert.equal(afg.stand, 'nog_niet');
  const pauze = stand({ pauzeCp: new Map([[1, 10]]), overrides: new Map([[1, [{ checkpointSeq: 2, status: 'rejected', at: 90 * M }]]]) });
  assert.equal(pauze.stand, 'nu_hier');
  assert.equal(stand({ overrides: new Map([[1, [{ checkpointSeq: 5, status: 'hit', at: 90 * M }]]]) }).stand, 'nog_niet');
});
