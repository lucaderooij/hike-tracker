// Ronde 5 Taak 6 (P9): m1 in de server is exact het prototype van ronde 4 (scripts/onderzoek/achteraf.js), op ≥ 200 bankwandelingen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST } from '../scripts/simulatie/run.js';
import { achteraf, ACHTERAF } from '../scripts/onderzoek/achteraf.js';
import { m1Passages, M1 } from '../server/logic/voorstellen.js';

test('M1 heeft exact de parameters van ACHTERAF (ronde 4)', () => {
  for (const [k, v] of Object.entries(M1)) assert.equal(v, ACHTERAF[k], k);
});

test('m1Passages = achteraf(...).methodes.m1.hits op alle omgevingen, telefoonklassen en paden (vaste seed)', () => {
  let n = 0, hits = 0;
  for (const gebied of GEBIEDEN) {
    const D = gebiedD(gebied);
    for (const padNr of PADEN_LIJST) {
      const run = maakRun(D, padNr, 1);
      for (const klasse of KLASSEN_LIJST) {
        const fixes = run.fixesVoor(klasse);
        const verwacht = achteraf({ cps: D.cps, fixes, methode: 'm1' }).methodes.m1.hits;
        const echt = m1Passages({ cps: D.cps, fixes }).map(({ seq, at }) => ({ seq, at }));
        assert.deepEqual(echt, verwacht, `${gebied} pad ${padNr} ${klasse}`);
        n++; hits += echt.length;
      }
    }
  }
  assert.ok(n >= 200, `${n} wandelingen`);
  assert.ok(hits > 1000, `${hits} passages vergeleken`);
});
