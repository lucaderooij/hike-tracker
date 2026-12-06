#!/usr/bin/env node
// Ronde 4 Taak 8: tabellen uit de uitvoer van hmm-bank.js. node scripts/onderzoek/hmm-rapport.js <bank.json> [--per omgeving,pad] [--varianten a,b]
import { readFileSync } from 'node:fs';
import { samenvat, tabel, telt } from '../simulatie/run.js';
import { pct } from '../vergelijk-adaptief.js';

const nl = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pp = (c) => (c.p == null ? '–' : `${c.p >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`);

/** Meetlat per variant: totaal, Δ t.o.v. uit, eerlijkheid T1/T2, rekentijd en vertraging. */
export function meetlat(res, namen) {
  const rs = res.filter(telt);
  const items = rs.map((r) => ({ r, soort: null }));
  const goed = rs.filter((r) => r.klasse === 'T1' || r.klasse === 'T2').map((r) => ({ r, soort: null }));
  const ref = samenvat(items, 'uit');
  const regels = ['| variant | gemist % | Δ gemist (pp, 95 %) | relatief | vals /100 | Δ vals (per 100, 95 %) | T1/T2 Δ gemist (pp) | T1/T2 Δ vals | ms/fix med. / p95 | vertraging s med. / p90 | 1 ≥25 % minder | 2 vals | 3 eerlijk | 4 rekentijd |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const rij = [];
  for (const n of namen) {
    const s = samenvat(items, n), g = samenvat(goed, n);
    const ms = rs.map((r) => r.v[n].ms), vt = rs.flatMap((r) => r.v[n].vt ?? []);
    const rel = ref.gemist.p ? (s.gemist.p - ref.gemist.p) / ref.gemist.p : null;
    const c1 = n !== 'uit' && rel != null && rel <= -0.25;
    // niet hoger: 0 ligt in het 95 %-interval (of het interval ligt lager) én het puntverschil is ≤ +0,5 per 100
    const c2 = n !== 'uit' && s.dVals.lo <= 0 && s.dVals.p * 100 <= 0.5;
    const c3 = n !== 'uit' && g.dGemist.p * 100 <= 0.5 && g.dVals.p * 100 <= 0.5;
    const c4 = pct(ms, 0.5) <= 5;
    rij.push({ n, gemist: s.gemist.p, dG: s.dGemist, vals: s.vals.p, dV: s.dVals, rel, c1, c2, c3, c4 });
    regels.push(`| ${n} | ${nl(s.gemist.p * 100, 2)} | ${n === 'uit' ? '–' : pp(s.dGemist)} | ${n === 'uit' ? '–' : `${nl(rel * 100, 0)} %`} | ${nl(s.vals.p * 100, 2)} | ${n === 'uit' ? '–' : pp(s.dVals)} | ${n === 'uit' ? '–' : nl(g.dGemist.p * 100, 2)} | ${n === 'uit' ? '–' : nl(g.dVals.p * 100, 2)} | ${nl(pct(ms, 0.5), 3)} / ${nl(pct(ms, 0.95), 3)} | ${nl(pct(vt, 0.5), 0)} / ${nl(pct(vt, 0.9), 0)} | ${n === 'uit' ? '–' : c1 ? '✔' : '✘'} | ${n === 'uit' ? '–' : c2 ? '✔' : '✘'} | ${n === 'uit' ? '–' : c3 ? '✔' : '✘'} | ${c4 ? '✔' : '✘'} |`);
  }
  return { md: regels.join('\n'), rij };
}

/** Compacte tabel: gemist % en vals per 100 per groep (rijen) × variant (kolommen). */
export function kruistabel(res, namen, sleutel, kop) {
  const rs = res.filter(telt), groepen = new Map();
  for (const r of rs) { const k = sleutel(r); if (!groepen.has(k)) groepen.set(k, []); groepen.get(k).push({ r, soort: null }); }
  const regels = [`| ${kop} | ${namen.join(' | ')} |`, `|---|${namen.map(() => '---').join('|')}|`];
  for (const [k, g] of groepen) regels.push(`| ${k} | ${namen.map((n) => { const s = samenvat(g, n); return `${nl(s.gemist.p * 100, 1)} / ${nl(s.vals.p * 100, 1)}`; }).join(' | ')} |`);
  return regels.join('\n');
}

if (process.argv[1]?.endsWith('hmm-rapport.js')) {
  const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const res = data.resultaten;
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const namen = arg('varianten') ? arg('varianten').split(',') : Object.keys(res[0].v);
  console.log(`Commit ${data.commit}; commando \`${data.cmd}\`; ${res.length} runs; ${data.sec} s; params ${JSON.stringify(data.params)}\n`);
  console.log('## Meetlat (totaal)\n' + meetlat(res, namen).md);
  console.log('\n## Gemist % / vals per 100 per omgeving\n' + kruistabel(res, namen, (r) => r.gebied, 'omgeving'));
  console.log('\n## Gemist % / vals per 100 per looppad\n' + kruistabel(res, namen, (r) => r.pad, 'pad'));
  console.log('\n## Gemist % / vals per 100 per klasse\n' + kruistabel(res, namen, (r) => r.klasse, 'klasse'));
  if (process.argv.includes('--vol')) for (const per of (arg('per', 'omgeving,pad')).split(',')) console.log(`\n## Volle tabel per ${per}\n` + tabel(res, { per, varianten: namen }));
  const fout = res.filter((r) => r.osmFout);
  if (fout.length) {
    console.log('\n## OSM-fout: alleen het checkpoint achter het weggehaalde stuk (gemist / gepasseerd)');
    console.log(`| variant | gemist bij het fout-checkpoint |\n|---|---|`);
    for (const n of namen) {
      let fn = 0, p = 0;
      for (const r of fout.filter(telt)) { const i = r.cpSeq.indexOf(r.osmFout.seq); if (r.ws[i] !== 'g') continue; p++; if (!r.v[n].hits.includes(r.osmFout.seq)) fn++; }
      console.log(`| ${n} | ${fn} / ${p} (${nl((fn / p) * 100, 1)} %) |`);
    }
  }
}
