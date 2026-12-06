#!/usr/bin/env node
// Ronde 4 Taak 9: tabellen uit de uitvoer van achteraf-bank.js.
//   node scripts/onderzoek/achteraf-rapport.js <bank.json> --meting <t9 meting.json> --hmm-meting <t8 meting.json> [--vol]
// Criterium 4 (rekentijd) komt uit de aparte metingen (één thread), niet uit de bank (6 werkers tegelijk):
// live/bijna-live ≤ 5 ms per fix; achteraf ≤ 10 s per hike van 4 uur met 150 patrouilles (gemiddelde schatting).
import { readFileSync } from 'node:fs';
import { samenvat, tabel, telt } from '../simulatie/run.js';
import { kruistabel } from './hmm-rapport.js';

const nl = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pp = (c) => (c.p == null ? '–' : `${c.p >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`);
const vink = (b) => (b ? '✔' : '✘');

/**
 * Fixronde 1: varianten afleiden uit de opgeslagen hits per run (zelfde fixes, zelfde grondwaarheid), zonder de bank opnieuw te draaien.
 * - 'cK mX' uit de run van 2026-12-06 = cK− (toevoegen kans ≥ 0,9 én schrappen kans ≤ 0,1) → hernoemd.
 * - 'cK+ mX' = uit ∪ (hits van cK− die live niet had) = alleen de zekere toevoegingen.
 * - 'a+ mX' = aan ∪ hits van mX achteraf.
 * Klok en meldingen blijven die van `uit` (zoals de adapter). Werklast (vs) uit de ware status per checkpoint.
 */
export function afleiden(res) {
  for (const r of res) {
    const ws = new Map(r.cpSeq.map((s, i) => [s, r.ws[i]]));
    const maak = (basis, extra, weg = []) => {
      const B = new Set(basis), plus = [...new Set(extra)].filter((s) => !B.has(s)), W = new Set(weg);
      const hits = [...basis.filter((s) => !W.has(s)), ...plus];
      const H = new Set(hits);
      const tel = (l, w) => l.filter((s) => ws.get(s) === w).length;
      return { ...r.v.uit, hits, alleenRef: r.v.uit.hits.filter((s) => !H.has(s)).length,
        vs: { p: plus.length, m: weg.length, pf: tel(plus, 'n'), mf: tel(weg, 'g'), po: tel(plus, 'o'), mo: tel(weg, 'o') } };
    };
    for (const m of ['m1', 'm3', 'm4']) {
      const oud = r.v[`cK ${m}`];
      if (oud) { r.v[`cK− ${m}`] = oud; delete r.v[`cK ${m}`]; }
      const k = r.v[`cK− ${m}`];
      if (k && !r.v[`cK+ ${m}`]) r.v[`cK+ ${m}`] = maak(r.v.uit.hits, k.hits);
    }
    for (const m of ['m1', 'm3']) if (!r.v[`a+ ${m}`]) r.v[`a+ ${m}`] = maak(r.v.aan.hits, r.v[`${m} achteraf`].hits);
  }
  return res;
}

/** Rekentijd per variant: { tekst, ok }. */
export function rekentijd(naam, mt, hm) {
  const m2 = hm.totaal['hmm+gang+offroad achteraf'], m2l = hm.totaal['hmm+gang+offroad live'];
  const s = { m1: mt.totaal.m1.schattingHikeS, m3: mt.totaal.m3.schattingHikeS };
  s.m2 = m2.schattingHikeS; s.m4 = mt.totaal['m1+m3+m4'].schattingHikeS + m2.schattingHikeS;
  if (naam === 'uit' || naam === 'aan') return { tekst: 'live (Taak 3)', ok: true };
  if (/live\d+/.test(naam)) return { tekst: `${nl(m2l.gemMsPerFix, 3)} ms/fix`, ok: m2l.gemMsPerFix <= 5 };
  const m = naam.match(/m\d/)[0];
  return { tekst: `${nl(s[m], 1)} s/hike`, ok: s[m] <= 10 };
}

export function meetlat(res, namen, mt, hm) {
  const rs = res.filter(telt);
  const items = rs.map((r) => ({ r, soort: null }));
  const goed = rs.filter((r) => r.klasse === 'T1' || r.klasse === 'T2').map((r) => ({ r, soort: null }));
  const ref = samenvat(items, 'uit');
  const regels = ['| variant | gemist % | Δ gemist (pp, 95 %) | relatief | vals /100 | Δ vals (per 100, 95 %) | T1/T2 Δ gemist (pp) | T1/T2 Δ vals | rekentijd | 1 ≥ 25 % minder | 2 vals | 3 eerlijk | 4 rekentijd |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const rij = [];
  for (const n of namen) {
    const s = samenvat(items, n), g = samenvat(goed, n);
    const rel = ref.gemist.p ? (s.gemist.p - ref.gemist.p) / ref.gemist.p : null;
    const c1 = rel != null && rel <= -0.25;
    const c2 = s.dVals.lo <= 0 && s.dVals.p * 100 <= 0.5;
    const c3 = g.dGemist.p * 100 <= 0.5 && g.dVals.p * 100 <= 0.5;
    const rt = rekentijd(n, mt, hm);
    rij.push({ n, gemist: s.gemist.p, vals: s.vals.p, rel, c1, c2, c3, c4: rt.ok });
    const ik = n === 'uit';
    regels.push(`| ${n} | ${nl(s.gemist.p * 100, 2)} | ${ik ? '–' : pp(s.dGemist)} | ${ik ? '–' : `${nl(rel * 100, 0)} %`} | ${nl(s.vals.p * 100, 2)} | ${ik ? '–' : pp(s.dVals)} | ${ik ? '–' : nl(g.dGemist.p * 100, 2)} | ${ik ? '–' : nl(g.dVals.p * 100, 2)} | ${rt.tekst} | ${ik ? '–' : vink(c1)} | ${ik ? '–' : vink(c2)} | ${ik ? '–' : vink(c3)} | ${vink(rt.ok)} |`);
  }
  return { md: regels.join('\n'), rij };
}

/** Vals afgestreept: alleen live (uit) en alleen de variant, en gemist: alleen live en alleen de variant (aantallen checkpoints). */
export function kruisFouten(res, namen) {
  const rs = res.filter(telt);
  const regels = ['| variant | vals afgestreept door live, niet door de variant | vals afgestreept door de variant, niet door live | gepasseerd: live vond het, de variant mist het | gepasseerd: live miste het, de variant vindt het |', '|---|---|---|---|---|'];
  for (const n of namen) {
    let a = 0, b = 0, c = 0, d = 0;
    for (const r of rs) {
      const L = new Set(r.v.uit.hits), V = new Set(r.v[n].hits);
      for (let i = 0; i < r.ws.length; i++) {
        const s = r.cpSeq[i], w = r.ws[i];
        if (w === 'n') { if (L.has(s) && !V.has(s)) a++; if (V.has(s) && !L.has(s)) b++; }
        if (w === 'g') { if (!L.has(s) && V.has(s)) c++; if (!V.has(s) && L.has(s)) d++; }
      }
    }
    regels.push(`| ${n} | ${a} | ${b} | ${d} | ${c} |`);
  }
  return regels.join('\n');
}

/** Werklast variant (c): voorstellen per team per hike en het aandeel fout. */
export function werklast(res, namen) {
  const rs = res.filter(telt);
  const regels = ['| variant | voorstellen per team-hike (toevoegen / schrappen) | toevoegen fout (niet gepasseerd) | schrappen fout (wel gepasseerd) | onbeslist (10–30 m) | team-hikes zonder voorstel |', '|---|---|---|---|---|---|'];
  for (const n of namen.filter((x) => /^c/.test(x))) {
    let p = 0, m = 0, pf = 0, mf = 0, o = 0, nul = 0;
    for (const r of rs) { const v = r.v[n].vs; p += v.p; m += v.m; pf += v.pf; mf += v.mf; o += v.po + v.mo; if (!v.p && !v.m) nul++; }
    regels.push(`| ${n} | ${nl(p / rs.length, 2)} / ${nl(m / rs.length, 2)} | ${pf} van ${p} (${nl(p ? (pf / p) * 100 : 0, 1)} %) | ${mf} van ${m} (${nl(m ? (mf / m) * 100 : 0, 1)} %) | ${o} | ${nl((nul / rs.length) * 100, 1)} % |`);
  }
  return regels.join('\n');
}

/** Per risicoklasse van het checkpoint (Taak 6): gemist % / vals per 100. */
export function perRisico(res, namen) {
  const rs = res.filter(telt);
  const regels = [`| risico | ${namen.join(' | ')} |`, `|---|${namen.map(() => '---').join('|')}|`];
  for (const k of ['laag', 'midden', 'hoog']) {
    regels.push(`| ${k} | ${namen.map((n) => {
      let fn = 0, P = 0, fp = 0, N = 0;
      for (const r of rs) { const H = new Set(r.v[n].hits); r.ws.split('').forEach((w, i) => { if (r.cpRisico[i] !== k) return; const h = H.has(r.cpSeq[i]); if (w === 'g') { P++; if (!h) fn++; } else if (w === 'n') { N++; if (h) fp++; } }); }
      return `${nl(P ? (fn / P) * 100 : null, 2)} / ${nl(N ? (fp / N) * 100 : null, 2)}`;
    }).join(' | ')} |`);
  }
  return regels.join('\n');
}

if (process.argv[1]?.endsWith('achteraf-rapport.js')) {
  const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const mt = JSON.parse(readFileSync(arg('meting'), 'utf8')), hm = JSON.parse(readFileSync(arg('hmm-meting'), 'utf8'));
  const res = afleiden(data.resultaten);
  const namen = arg('varianten') ? arg('varianten').split(',') : Object.keys(res[0].v);
  const kort = ['uit', 'aan', 'm2 live60', 'm1 achteraf', 'm2 achteraf', 'm3 achteraf', 'm4 achteraf', 'c+ m1', 'cK+ m1', 'c+ m4', 'a+ m1'];
  console.log(`Commit ${data.commit}; commando \`${data.cmd}\`; ${res.length} runs (${res.filter(telt).length} tellen mee); ${data.sec} s\n`);
  console.log('## Meetlat (totaal)\n' + meetlat(res, namen, mt, hm).md);
  console.log('\n## Voegt `aan` iets toe bovenop achteraf? (gepaard: a+ mX t.o.v. c+ mX)');
  console.log('| vergelijking | gemist % (X/N) | vals /100 (X/N) | Δ gemist (pp, 95 %) | Δ vals (per 100, 95 %) |\n|---|---|---|---|---|');
  const items = res.filter(telt).map((r) => ({ r, soort: null }));
  for (const m of ['m1', 'm3']) {
    const a = samenvat(items, `a+ ${m}`, `c+ ${m}`), c = samenvat(items, `c+ ${m}`);
    const g = (x) => `${nl(x.p * 100, 2)} (${x.X}/${x.N})`;
    console.log(`| a+ ${m} vs c+ ${m} | ${g(a.gemist)} vs ${g(c.gemist)} | ${g(a.vals)} vs ${g(c.vals)} | ${pp(a.dGemist)} | ${pp(a.dVals)} |`);
  }
  console.log('\n## Vals en gemist: live tegen variant (aantallen checkpoints)\n' + kruisFouten(res, namen.filter((n) => n !== 'uit')));
  console.log('\n## Werklast variant (c)\n' + werklast(res, namen));
  console.log('\n## Gemist % / vals per 100 per omgeving\n' + kruistabel(res, kort, (r) => r.gebied, 'omgeving'));
  console.log('\n## Gemist % / vals per 100 per klasse\n' + kruistabel(res, kort, (r) => r.klasse, 'klasse'));
  console.log('\n## Gemist % / vals per 100 per looppad\n' + kruistabel(res, kort, (r) => r.pad, 'pad'));
  console.log('\n## Gemist % / vals per 100 per risicoklasse (Taak 6)\n' + perRisico(res, kort));
  if (process.argv.includes('--vol')) for (const per of ['omgeving', 'klasse', 'pad']) console.log(`\n## Volle tabel per ${per}\n` + tabel(res, { per, varianten: namen }));
}
