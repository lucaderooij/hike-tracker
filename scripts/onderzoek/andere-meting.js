#!/usr/bin/env node
// Ronde 4 Taak 10: rekentijd live (ms per ontvangen fix, mediaan over runs) van de varianten, één thread, op een rustige machine.
// Per gebied pad 1–8, seed 1, klasse T3. ms per fix = ingest-tijd van de server / aantal fixes dat de server kreeg (samen: 2× zoveel).
import { GEBIEDEN } from '../simulatie/run.js';
import { ruimVariantenOp } from '../simulatie/varianten.js';
import { andereJob, OPTIES } from './andere-bank.js';
const per = {};
try {
  for (const gebied of GEBIEDEN) for (let padNr = 1; padNr <= 8; padNr++) {
    const [r] = await andereJob({ gebied, padNr, seed: 1, klassen: ['T3'] });
    if (r.padSoort === 'geen') continue;
    for (const [n, x] of Object.entries(r.v)) (per[n] ??= []).push(x.ms);
  }
} finally { ruimVariantenOp(); }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log(JSON.stringify({ opties: OPTIES, msPerFix: Object.fromEntries(Object.entries(per).map(([n, a]) => [n, +med(a).toFixed(3)])),
  max: Object.fromEntries(Object.entries(per).map(([n, a]) => [n, +Math.max(...a).toFixed(3)])) }, null, 1));
