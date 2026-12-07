#!/usr/bin/env node
// Ronde 5 Taak 10: gevoeligheid van het wegennet (HMM m2 live60 met gat-regel, `uit ∪ m2 live60 + gat-regel`), vooraf vastgelegd in
// docs/DECISIONS.md ("Ronde 5 Taak 10, Stap 1"): SIGMA_M, BETA_M en P_OFF elk ± 25 % en ± 50 % (de andere parameters zoals ronde 4),
// op de volle bank. Per wandeling draait `uit` (server) één keer; elke parameterset krijgt exact dezelfde fixes.
//   node scripts/onderzoek/hmm-gevoeligheid.js [--seeds 20] [--werkers 4] --json uit.json [--gebieden a,b] [--klassen T1] [--paden 1,3]
//   node scripts/onderzoek/hmm-gevoeligheid.js --rapport uit.json
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { HMM } from './hmm-afstrepen.js';
import { GEBIEDEN, telt } from '../simulatie/run.js';
import { ruimVariantenOp } from '../simulatie/varianten.js';

export const FACTOREN = { '−50': 0.5, '−25': 0.75, '+25': 1.25, '+50': 1.5 };
export const PARAMS = ['SIGMA_M', 'BETA_M', 'P_OFF'];
/** { basis: {}, 'SIGMA_M −25': { SIGMA_M: 7.5 }, … } */
export function psets() {
  const uit = { basis: {} };
  for (const p of PARAMS) for (const [f, k] of Object.entries(FACTOREN)) uit[`${p} ${f}`] = { [p]: HMM[p] * k };
  return uit;
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { hoofd, meetlat } = await import('./wegennet-bank.js');
  if (arg('rapport')) {
    const j = JSON.parse(readFileSync(arg('rapport'), 'utf8')); const rs = j.resultaten.filter(telt);
    const namen = Object.keys(rs[0].v).filter((n) => n.startsWith('U+gat ['));
    const M = meetlat(rs, ['uit', ...namen]);
    const nl = (x, d = 2) => (x == null ? '–' : x.toFixed(d).replace('.', ','));
    console.log(`Bron: commit ${j.commit}, \`${j.cmd}\`, ${rs.length} wandelingen (telt) van ${j.resultaten.length}, ${j.sec} s.\n`);
    console.log('| parameterset | waarde | gemist % (95 %-int.) | Δ gemist rel. | vals per 100 (95 %-int.) | Δ vals t.o.v. uit (pp, 95 %-int.) | crit. 2 |\n|---|---|---|---|---|---|---|');
    for (const [n, m] of Object.entries(M)) {
      const ps = n === 'uit' ? null : n.slice(7, -1); const pv = ps ? j.psets[ps] : null;
      console.log(`| ${n} | ${pv ? Object.entries(pv).map(([k, v]) => `${k} = ${nl(v, 4)}`).join(', ') || 'ronde 4' : '–'} | ${nl(m.s.gemist.p * 100)} (${nl(m.s.gemist.lo * 100)}–${nl(m.s.gemist.hi * 100)}) | ${n === 'uit' ? '–' : `${nl(m.rel * 100, 1)} %`} | ${nl(m.s.vals.p * 100)} (${nl(m.s.vals.lo * 100)}–${nl(m.s.vals.hi * 100)}) | ${n === 'uit' ? '–' : `${nl(m.s.dVals.p * 100)} (${nl(m.s.dVals.lo * 100)} tot ${nl(m.s.dVals.hi * 100)})`} | ${n === 'uit' ? '–' : m.c[2] ? '✔' : '✘'} |`);
    }
  } else {
    process.argv.push('--alleen-gevoeligheid', '--psets', JSON.stringify(psets()));
    hoofd({ script: 'hmm-gevoeligheid.js', standaardGebieden: () => GEBIEDEN }).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
  }
}
