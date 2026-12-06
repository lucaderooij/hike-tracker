#!/usr/bin/env node
// Ronde 4 Taak 9: rekentijd van achteraf corrigeren (m1 Kalman-smoother, m3 kans, m4 zonder de HMM-pass), in ms per fix, één thread.
// m2 (HMM) en daarmee het grootste deel van m4 komen uit de meting van Taak 8 (hmm-meting.js, hmm+gang+offroad achteraf).
// Schatting per hike: ms/fix × fixes per uur (zoals de bank) × 4 uur × 150 patrouilles.
import { gebiedD, maakRun, GEBIEDEN } from '../simulatie/run.js';
import { achteraf } from './achteraf.js';

const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const alle = { m1: [], m3: [], 'm1+m3+m4': [] }; const fph = [];
for (const g of GEBIEDEN) {
  const D = gebiedD(g);
  for (let pad = 1; pad <= 8; pad++) for (let seed = 1; seed <= 3; seed++) for (const kl of ['T3', 'T5']) {
    const run = maakRun(D, pad, seed); if (run.info.soort === 'geen') continue;
    const fixes = run.fixesVoor(kl);
    fph.push(fixes.length / ((fixes.at(-1).ts - fixes[0].ts) / 3.6e6));
    achteraf({ cps: D.cps, fixes: fixes.slice(0, 50) }); // opwarmen
    const t0 = performance.now(); const r = achteraf({ cps: D.cps, fixes, alleOordelen: true }); const tot = performance.now() - t0;
    alle.m1.push(r.methodes.m1.ms / fixes.length); alle.m3.push(r.methodes.m3.ms / fixes.length); alle['m1+m3+m4'].push(tot / fixes.length);
  }
}
const f = fph.reduce((a, b) => a + b, 0) / fph.length, uit = { fixesPerUur: +f.toFixed(0), totaal: {} };
for (const [k, xs] of Object.entries(alle)) {
  const gem = xs.reduce((a, b) => a + b, 0) / xs.length;
  uit.totaal[k] = { runs: xs.length, gemMsPerFix: +gem.toFixed(4), p95MsPerFix: +pct(xs, 0.95).toFixed(4),
    schattingHikeS: +((gem * f * 4 * 150) / 1000).toFixed(2), schattingHikeSp95: +((pct(xs, 0.95) * f * 4 * 150) / 1000).toFixed(2) };
}
console.log(JSON.stringify(uit, null, 1));
