// Ronde 6 Taak 12a: pure logica van scripts/onderzoek/wegennet-vervolg.js (W1-bron voorstel, W3-filter, m1-kans, criterium 5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nieuweVoorstellen, w3Voorstellen, m1Kansen, vsTel } from '../scripts/onderzoek/wegennet-vervolg.js';
import { m1Passages } from '../server/logic/voorstellen.js';

const LAT = 52.25, LON = 4.95, M = 111_195, K = Math.cos((LAT * Math.PI) / 180);
const ll = (x, y) => ({ lat: LAT + y / M, lon: LON + x / (K * M) });

test('W1: alleen m2-hits die live niet had, met bron voorstel', () => {
  const basis = [{ seq: 1, at: 100 }, { seq: 3, at: 300 }];
  const m2 = [{ seq: 1, at: 90 }, { seq: 2, at: 200 }, { seq: 4, at: 400 }];
  const uit = nieuweVoorstellen(basis, m2);
  assert.deepEqual(uit, [{ seq: 2, at: 200, kans: null, bron: 'voorstel' }, { seq: 4, at: 400, kans: null, bron: 'voorstel' }]);
});

test('W3: m2-voorstel telt alleen als m1 het ook voorstelt of de m1-kans ≥ drempel is', () => {
  const m1vs = [{ seq: 2, at: 200, kans: 0.6, bron: 'voorstel' }];
  const m2vs = [{ seq: 2, at: 210, kans: null, bron: 'voorstel' }, { seq: 5, at: 500, kans: null, bron: 'voorstel' },
    { seq: 6, at: 600, kans: null, bron: 'voorstel' }, { seq: 7, at: 700, kans: null, bron: 'voorstel' }];
  const kansen = new Map([[5, 0.9], [6, 0.8999], [2, 0.6]]); // 7: geen kans (geen bruikbare fixes) → valt weg
  const uit = w3Voorstellen(m1vs, m2vs, kansen, 0.9);
  assert.deepEqual(uit.map((p) => p.seq), [2, 5]);
  assert.equal(uit[0].kans, 0.6, 'het m1-voorstel zelf blijft (geen dubbel m2-voorstel)');
});

test('criterium 5: elk voorstel bij grondwaarheid n is fout', () => {
  const wsVan = new Map([[1, 'g'], [2, 'n'], [3, 'w'], [4, 'o'], [5, 'n']]);
  const t = vsTel([{ seq: 1, kans: null }, { seq: 2, kans: null }, { seq: 3, kans: 0.95 }, { seq: 4, kans: 0.2 }, { seq: 5, kans: 0.91 }], wsVan, 7);
  assert.deepEqual(t, { n: 5, fout: 2, g: 1, w: 1, o: 1, k90: 2, msAchteraf: 7 });
});

test('m1-kans: gelijk aan de kans van m1 voor door m1 voorgestelde checkpoints; ook kans zonder voorstel', () => {
  const cps = [{ seq: 1, ...ll(100, 3) }, { seq: 2, ...ll(250, -8) }, { seq: 3, ...ll(400, 0) }, { seq: 4, ...ll(300, 40) }];
  const fixes = [];
  for (let i = 0; i <= 120; i++) {
    const wob = ((i * 37) % 7) - 3; // vaste, kleine ruis
    fixes.push({ ...ll(i * 4.2, wob), accuracy: 6 + (i % 4), ts: 1_000_000 + i * 3000 });
  }
  const passages = m1Passages({ cps, fixes });
  const kansen = m1Kansen({ cps, fixes });
  assert.ok(passages.length >= 3);
  for (const p of passages) assert.equal(kansen.get(p.seq), p.kans, `checkpoint ${p.seq}`);
  assert.ok(!passages.some((p) => p.seq === 4), 'checkpoint 4 ligt 40 m van het spoor: geen m1-voorstel');
  assert.ok(kansen.get(4) < 0.01, 'maar wel een (kleine) kans');
});

test('m1-kans: zonder bruikbare fixes geen kansen', () => {
  assert.equal(m1Kansen({ cps: [{ seq: 1, ...ll(0, 0) }], fixes: [{ ...ll(0, 0), accuracy: 80, ts: 1 }] }).size, 0);
});

// Fixronde 1: Δ voor weg-varianten = verschil van percentages, elk op de eigen noemer.
import { verschilCI, samenvatV } from '../scripts/onderzoek/wegennet-vervolg.js';
import { ratioCI } from '../scripts/simulatie/run.js';

test('verschilCI: gelijke noemers → gelijk aan het oude gepaarde ratioCI', () => {
  const xv = [1, 0, 3, 2], xu = [0, 1, 1, 0], n = [10, 12, 9, 11];
  const a = verschilCI(xv, n, xu, n), b = ratioCI(xv.map((x, i) => x - xu[i]), n, false);
  for (const k of ['p', 'lo', 'hi']) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, k);
});

test('verschilCI: verschillende noemers → p_v − p_u (niet Σ(X_v − X_u)/ΣN_v)', () => {
  const a = verschilCI([2, 2], [39, 41], [2, 2], [41, 41]);
  assert.ok(Math.abs(a.p - (4 / 80 - 4 / 82)) < 1e-15);
  assert.ok(a.p > 0, 'zelfde aantal vals op minder n-checkpoints is een hoger percentage');
});

test('samenvatV: weg-variant telt op eigen checkpoints; Δ vals = verschil van percentages', () => {
  const rij = (seed, ws, wsWeg, uitHits, wegHits) => ({ gebied: 'g', pad: 1, seed, klasse: 'T3', ws, cpSeq: [...ws].map((_, i) => i + 1),
    wsWeg, cpSeqWeg: [...wsWeg].map((_, i) => i + 1), v: { uit: { hits: uitHits, ms: 1 }, W2: { hits: wegHits, ms: 1, weg: true } } });
  const rs = [rij(1, 'gnnn', 'gnn', [1, 2], [1, 2]), rij(2, 'gnnn', 'gnn', [1], [1])];
  const s = samenvatV(rs, 'W2');
  assert.equal(s.vals.p, 1 / 4); assert.ok(Math.abs(s.dVals.p - (1 / 4 - 1 / 6)) < 1e-15);
  assert.equal(samenvatV(rs, 'uit').dVals.p, 0);
});
