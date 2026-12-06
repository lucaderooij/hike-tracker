// Ronde 4 Taak 10: twee telefoons (samenvoegen, liegende telefoon) en kalibratie bij de start (prototypes in scripts/onderzoek/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samen, liegt, gemiddeld, TWEE } from '../scripts/onderzoek/tweeTelefoons.js';
import { factor, pasToe, KALIB } from '../scripts/onderzoek/kalibratie.js';
import { rng } from '../scripts/vergelijk-adaptief.js';

const P = { lat: 52.2, lon: 4.95 };
const k = 111195 * Math.cos((P.lat * Math.PI) / 180);
const op = (dx, dy, extra = {}) => ({ lat: P.lat + dy / 111195, lon: P.lon + dx / k, ...extra });

test('samenvoegen is deterministisch en op tijd gesorteerd', () => {
  const f1 = [op(0, 0, { accuracy: 5, ts: 1000 }), op(5, 0, { accuracy: 5, ts: 5000 })];
  const f2 = [op(1, 0, { accuracy: 6, ts: 2000 }), op(6, 0, { accuracy: 6, ts: 5000 })];
  const a = samen(f1, f2), b = samen(f1, f2);
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((f) => f.ts), [1000, 2000, 5000, 5000]);
  assert.equal(a[2], f1[1]); // bij gelijke tijd eerst telefoon 1
  assert.deepEqual(gemiddeld(f1, f2), gemiddeld(f1, f2));
  assert.deepEqual(liegt(f1, f2), liegt(f1, f2));
});

test('liegende telefoon: bij onenigheid > X valt de fix met de slechtste gemelde nauwkeurigheid weg', () => {
  const f1 = [op(0, 0, { accuracy: 5, ts: 1000 }), op(0, 10, { accuracy: 5, ts: 5000 })];
  // telefoon 2: eerste fix eens (3 m ernaast), tweede fix 60 m ernaast met slechte gemelde nauwkeurigheid
  const f2 = [op(3, 0, { accuracy: 6, ts: 2000 }), op(60, 10, { accuracy: 40, ts: 6000 })];
  const l = liegt(f1, f2);
  assert.equal(l.oneens, 1);
  assert.equal(l.fixes.length, 3);
  assert.ok(!l.fixes.includes(f2[1]), 'de slechte fix is weg');
  assert.ok(l.fixes.includes(f2[0]) && l.fixes.includes(f1[1]));
  const g = gemiddeld(f1, f2);
  assert.equal(g.oneens, 1);
  assert.equal(g.fixes[1].lat, f1[1].lat); // oneens → de betere fix
  assert.equal(g.fixes[1].lon, f1[1].lon);
  // eens → gewogen gemiddelde tussen de twee, nauwkeuriger dan elk afzonderlijk
  assert.ok(g.fixes[0].lon > f1[0].lon && g.fixes[0].lon < f2[0].lon);
  assert.ok(g.fixes[0].accuracy < 5);
  assert.equal(TWEE.ONENIG_M, 25);
});

test('kalibratiefactor: synthetische ruis met bekende spreiding, en begrenzing', () => {
  const r = rng('test-kalib');
  // ware fout: Rayleigh met 68 %-straal 10 m (σ per as = 10/1,5096); telefoon meldt 5 m → factor ≈ 2
  const sig = 10 / 1.5096;
  const fixes = Array.from({ length: 4000 }, () => op(sig * r.gauss(), sig * r.gauss(), { accuracy: 5 }));
  const f = factor(fixes, P);
  assert.ok(Math.abs(f.factor - 2) < 0.1, `factor ${f.factor}`);
  assert.equal(f.begrensd, false);
  // meldt 1 m → ruw 10, begrensd op 3; meldt 100 m → ruw 0,1, begrensd op 0,5
  assert.equal(factor(fixes.map((x) => ({ ...x, accuracy: 1 })), P).factor, KALIB.MAX);
  assert.equal(factor(fixes.map((x) => ({ ...x, accuracy: 100 })), P).factor, KALIB.MIN);
  assert.ok(factor(fixes.map((x) => ({ ...x, accuracy: 1 })), P).begrensd);
  // te weinig fixes → 1
  assert.equal(factor(fixes.slice(0, KALIB.MIN_FIXES - 1), P).factor, 1);
  assert.deepEqual(pasToe([{ accuracy: 4.1 }, { accuracy: null }], 2), [{ accuracy: 8.2 }, { accuracy: null }]);
});

test('adapter: triviale variant (fixes van telefoon 1 door uit) geeft exact de telling van de bank', async () => {
  const { draaiJob } = await import('../scripts/simulatie/run.js');
  const { VARIANTEN, ruimVariantenOp } = await import('../scripts/simulatie/varianten.js');
  const { andereJob } = await import('../scripts/onderzoek/andere-bank.js');
  try {
    for (const [gebied, padNr, seed] of [['veluwe', 4, 2], ['rotterdam', 1, 1]]) {
      const job = { gebied, padNr, seed, klassen: ['T3', 'T5'] };
      const bank = await draaiJob({ ...job, varianten: { uit: VARIANTEN.uit } });
      const adapter = await andereJob({ ...job, refs: ['uit'], opties: ['triviaal'] });
      assert.equal(adapter.length, bank.length);
      bank.forEach((b, i) => {
        const zonder = ({ ms, vt, ...x }) => x;
        assert.deepEqual(zonder(adapter[i].v.uit), zonder(b.v.uit));
        assert.deepEqual(zonder(adapter[i].v.triviaal), zonder(b.v.uit), `${gebied} pad ${padNr} ${b.klasse}`);
        assert.equal(adapter[i].ws, b.ws);
      });
    }
  } finally { ruimVariantenOp(); }
});
