#!/usr/bin/env node
// Ronde 4 Taak 10: tabellen uit de uitvoer van andere-bank.js.
//   node scripts/onderzoek/andere-rapport.js <bank.json> [--meting <meting.json>] [--vol]
// Criterium 4 (rekentijd live ≤ 5 ms per fix) komt uit de aparte meting (andere-meting.js, één thread), niet uit de bank.
import { readFileSync } from 'node:fs';
import { samenvat, tabel, telt } from '../simulatie/run.js';
import { kruistabel } from './hmm-rapport.js';

const nl = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pp = (c) => (c.p == null ? '–' : `${c.p >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`);
const vink = (b) => (b ? '✔' : '✘');

/** Meetlat (M10) per variant over de gegeven runs; ref = 'uit'. msFix: { variant: ms per fix } uit de aparte meting. */
export function meetlat(res, namen, msFix = {}) {
  const rs = res.filter(telt);
  const items = rs.map((r) => ({ r, soort: null }));
  const goed = rs.filter((r) => r.klasse === 'T1' || r.klasse === 'T2').map((r) => ({ r, soort: null }));
  const ref = samenvat(items, 'uit');
  const regels = ['| variant | gemist % | Δ gemist (pp, 95 %) | relatief | vals /100 | Δ vals (per 100, 95 %) | T1/T2 Δ gemist (pp) | T1/T2 Δ vals | klokstart ± 30 s | ms/fix | 1 | 2 | 3 | 4 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const rij = [];
  for (const n of namen) {
    const s = samenvat(items, n), g = samenvat(goed, n);
    const rel = ref.gemist.p ? (s.gemist.p - ref.gemist.p) / ref.gemist.p : null;
    const c1 = rel != null && rel <= -0.25, c2 = s.dVals.lo <= 0 && s.dVals.p * 100 <= 0.5;
    const c3 = g.dGemist.p * 100 <= 0.5 && g.dVals.p * 100 <= 0.5;
    const ms = msFix[n]; const c4 = ms == null ? null : ms <= 5;
    rij.push({ n, gemist: s.gemist.p, vals: s.vals.p, rel, c1, c2, c3, c4 });
    const ik = n === 'uit';
    regels.push(`| ${n} | ${nl(s.gemist.p * 100, 2)} | ${ik ? '–' : pp(s.dGemist)} | ${ik ? '–' : `${nl(rel * 100, 0)} %`} | ${nl(s.vals.p * 100, 2)} | ${ik ? '–' : pp(s.dVals)} | ${ik ? '–' : nl(g.dGemist.p * 100, 2)} | ${ik ? '–' : nl(g.dVals.p * 100, 2)} | ${nl(s.start.p * 100, 1)} % | ${ms == null ? '–' : nl(ms, 3)} | ${ik ? '–' : vink(c1)} | ${ik ? '–' : vink(c2)} | ${ik ? '–' : vink(c3)} | ${c4 == null ? '–' : vink(c4)} |`);
  }
  return { md: regels.join('\n'), rij };
}

/** Kalibratiefactor per klasse: mediaan, p10–p90, aandeel begrensd. */
export function factoren(res) {
  const per = {};
  for (const r of res.filter(telt)) if (r.kalib) (per[r.klasse] ??= []).push(r.kalib);
  const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const regels = ['| klasse | runs | factor mediaan | p10 – p90 | begrensd |', '|---|---|---|---|---|'];
  for (const [k, xs] of Object.entries(per).sort()) {
    const f = xs.map((x) => x.f);
    regels.push(`| ${k} | ${xs.length} | ${nl(q(f, 0.5), 2)} | ${nl(q(f, 0.1), 2)} – ${nl(q(f, 0.9), 2)} | ${nl((xs.filter((x) => x.begrensd).length / xs.length) * 100, 1)} % |`);
  }
  return regels.join('\n');
}

/** Aandeel meetmomenten waarop de twee telefoons het oneens waren (> X). */
export function oneens(res, namen) {
  const rs = res.filter(telt);
  const regels = ['| variant | momenten oneens (> X) |', '|---|---|'];
  for (const n of namen) {
    let o = 0, t = 0;
    for (const r of rs) { const x = r.v[n]; if (x?.oneens == null) continue; o += x.oneens; t += r.nFix; }
    if (t) regels.push(`| ${n} | ${nl((o / t) * 100, 2)} % |`);
  }
  return regels.join('\n');
}

if (process.argv[1]?.endsWith('andere-rapport.js')) {
  const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const msFix = arg('meting') ? JSON.parse(readFileSync(arg('meting'), 'utf8')).msPerFix : {};
  const res = data.resultaten;
  const namen = Object.keys(res[0].v);
  console.log(`Commit ${data.commit}; commando \`${data.cmd}\`; ${res.length} runs (${res.filter(telt).length} tellen mee); ${data.sec} s\n`);
  console.log('## Meetlat (totaal)\n' + meetlat(res, namen, msFix).md);
  for (const kl of ['T1', 'T2', 'T3', 'T4', 'T5']) {
    console.log(`\n## Meetlat alleen ${kl}\n` + meetlat(res.filter((r) => r.klasse === kl), namen, msFix).md);
  }
  console.log('\n## Kalibratiefactor per klasse\n' + factoren(res));
  console.log('\n## Twee telefoons: oneens\n' + oneens(res, namen));
  console.log('\n## Gemist % / vals per 100 per omgeving\n' + kruistabel(res, namen, (r) => r.gebied, 'omgeving'));
  console.log('\n## Gemist % / vals per 100 per klasse\n' + kruistabel(res, namen, (r) => r.klasse, 'klasse'));
  if (process.argv.includes('--vol')) for (const per of ['omgeving', 'klasse']) console.log(`\n## Volle tabel per ${per}\n` + tabel(res, { per, varianten: namen }));
}
