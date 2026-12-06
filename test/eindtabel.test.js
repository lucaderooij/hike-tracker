import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unie, perOmgeving } from '../scripts/onderzoek/eindtabel.js';

// Twee runs in één gebied; 3 checkpoints: 1 en 2 echt gepasseerd ('g'), 3 niet ('n').
const run = (seed, uitHits, bHits) => ({
  gebied: 'proef', klasse: 'T2', pad: 1, seed, padSoort: 'route', cpSeq: [1, 2, 3], cpSoort: ['open', 'open', 'open'], ws: ['g', 'g', 'n'],
  v: { uit: { hits: uitHits, alleenRef: 0 }, b: { hits: bHits, alleenRef: 0 } },
});

test('unie neemt de hits van beide varianten samen', () => {
  const res = [run(1, [1], [2]), run(2, [], [3])];
  const naam = unie(res, 'uit', 'b');
  assert.equal(naam, 'uit ∪ b');
  assert.deepEqual(res[0].v[naam].hits.sort(), [1, 2]);
  assert.deepEqual(res[1].v[naam].hits, [3]);
});

test('perOmgeving telt gemist % en vals per 100 per gebied', () => {
  const res = [run(1, [1], [2]), run(2, [], [3])];
  const naam = unie(res, 'uit', 'b');
  const md = perOmgeving(res, ['uit', 'b', naam]);
  const rij = md.split('\n').find((l) => l.startsWith('| proef'));
  // uit: 3 van 4 gepasseerd gemist (75 %), 0 van 2 vals; b: 3 van 4 gemist, 1 van 2 vals (50 per 100);
  // unie: 2 van 4 gemist (50 %), 1 van 2 vals.
  assert.equal(rij, '| proef | 75,0 / 0,0 | 75,0 / 50,0 | 50,0 / 50,0 |');
});
