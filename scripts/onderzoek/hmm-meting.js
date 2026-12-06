#!/usr/bin/env node
// Ronde 4 Taak 8: rekentijd van HMM-afstrepen. Per gebied: voorbereiden van de graaf (één keer per hike), achteraf (alleen de pass +
// terugwerken + afstrepen) en live (pass met vastleggen voor 30/60/120 s) in ms per fix, gemiddeld en p95 over runs (pad 1–8, seeds 1–3,
// klasse T3 en T5). Schatting achteraf per hike: ms/fix × fixes in 4 uur (interval zoals de bank) × 150 patrouilles.
import { gebiedD, maakRun, GEBIEDEN } from '../simulatie/run.js';
import { bereidGraaf, hmmAfstrepen, HMM_VARIANTEN } from './hmm-afstrepen.js';
import { buildWalkGraph } from '../../server/services/walkGraph.js';

const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const uit = { per: [], totaal: {} };
const alle = {};
let fixesPerUur = [];
for (const g of GEBIEDEN) {
  const D = gebiedD(g);
  const t0 = performance.now(); const G = bereidGraaf(buildWalkGraph(D.o.wegen), D.route); const prepMs = performance.now() - t0;
  const rij = { gebied: g, knopen: G.graph.nodes.length, wegstukken: G.graph.edges.length, prepMs: +prepMs.toFixed(0) };
  for (let pad = 1; pad <= 8; pad++) for (let seed = 1; seed <= 3; seed++) for (const kl of ['T3', 'T5']) {
    const run = maakRun(D, pad, seed); if (run.info.soort === 'geen') continue;
    const fixes = run.fixesVoor(kl);
    fixesPerUur.push(fixes.length / ((fixes.at(-1).ts - fixes[0].ts) / 3.6e6));
    for (const [naam, o] of Object.entries(HMM_VARIANTEN)) {
      hmmAfstrepen(G, fixes.slice(0, 50), D.cps, o); // opwarmen
      let s = performance.now(); hmmAfstrepen(G, fixes, D.cps, { ...o, vertragingen: [] }); const a = (performance.now() - s) / fixes.length;
      s = performance.now(); hmmAfstrepen(G, fixes, D.cps, { ...o, vertragingen: [30, 60, 120] }); const l = (performance.now() - s) / fixes.length;
      (alle[`${naam} achteraf`] ??= []).push(a); (alle[`${naam} live`] ??= []).push(l);
      (rij[naam] ??= []).push(a);
    }
  }
  for (const n of Object.keys(HMM_VARIANTEN)) rij[n] = +(rij[n].reduce((x, y) => x + y, 0) / rij[n].length).toFixed(4);
  uit.per.push(rij);
}
const fph = fixesPerUur.reduce((a, b) => a + b, 0) / fixesPerUur.length;
for (const [k, xs] of Object.entries(alle)) {
  const gem = xs.reduce((a, b) => a + b, 0) / xs.length;
  uit.totaal[k] = { gemMsPerFix: +gem.toFixed(4), p95MsPerFix: +pct(xs, 0.95).toFixed(4), maxMsPerFix: +Math.max(...xs).toFixed(4),
    schattingHikeS: +((gem * fph * 4 * 150) / 1000).toFixed(1), schattingHikeSp95: +((pct(xs, 0.95) * fph * 4 * 150) / 1000).toFixed(1) };
}
uit.fixesPerUur = +fph.toFixed(0);
console.log(JSON.stringify(uit, null, 1));
