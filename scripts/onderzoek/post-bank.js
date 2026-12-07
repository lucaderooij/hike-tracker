#!/usr/bin/env node
// Ronde 6 Taak 4 (Q2, J5): bankmeting van de aanwezigheid bij een post (server/logic/postAanwezig.js).
//   node scripts/onderzoek/post-bank.js [--seeds 20] [--posten 4] [--json uit.json] [--opties '{"KANS_TERUG":0.5}']
// --opties: andere waarden voor AANWEZIG (alleen om opties te meten; de standaard is Q2).
// Per gebied (7) × telefoonklasse (T1–T5) × post (checkpoints van de route) × seed: een patrouille staat 3–15 min bij de post
// (stoppunt 0–10 m van het midden) en loopt verder; daarnaast loopt een patrouille zonder te stoppen langs op 0, 10 en 20 m.
// Grondwaarheid: het ware pad binnen straalM (30 m). Gemeten:
//   nooit aangekomen  — staan zonder 'aangekomen';
//   vals aangekomen   — langslopen met een 'aangekomen';
//   te vroeg weg      — een 'weg' die bevestigd wordt terwijl de patrouille nog staat;
//   pauzefout         — |(weg.at − aangekomen.at) − (waar.uit − waar.in)| in s (mediaan, p95), alleen bij één aankomst en één vertrek.
// Alleen nagebootste data (scripts/simulatie), geen echte GPS.
import { writeFileSync } from 'node:fs';
import { rng } from '../vergelijk-adaptief.js';
import { gebiedD, GEBIEDEN, KLASSEN_LIJST } from '../simulatie/run.js';
import { postBezoek, speel } from '../simulatie/post.js';
import { maakAanwezigheid, AANWEZIG, POST_OPTIES } from '../../server/logic/postAanwezig.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const OPTIE = arg('optie', 'Q2');
if (!POST_OPTIES[OPTIE]) { console.error(`onbekende --optie ${OPTIE}; kies uit ${Object.keys(POST_OPTIES).join(', ')}`); process.exit(2); }
const A = { ...AANWEZIG, ...POST_OPTIES[OPTIE], ...JSON.parse(arg('opties', '{}')) };
const BOS_SEEDS = Number(arg('bos-seeds', 100));
const SEEDS = Number(arg('seeds', 20)), POSTEN = Number(arg('posten', 4)), JSON_UIT = arg('json', null);
const STRAAL = 30, LANGS = [0, 10, 20], LANGS_SEEDS = Number(arg('langs-seeds', 5));
// Stoppunt: hoofdpopulatie 0–10 m van het midden (aanname: de post staat op het kruispunt); plus vaste 15, 20 en 25 m (post naast het kruispunt).
const STOPS = ['0–10', 15, 20, 25];

const t0 = Date.now();
const rijen = [];
for (const gebied of GEBIEDEN) {
  const D = gebiedD(gebied);
  const cps = D.cps.filter((_, i) => i % Math.max(1, Math.floor(D.cps.length / POSTEN)) === 0).slice(0, POSTEN);
  for (const klasse of KLASSEN_LIJST) for (const cp of cps) {
    const post = { lat: cp.lat, lon: cp.lon, straalM: STRAAL };
    const opts = { post, straalM: STRAAL, klasse, omgevingSoort: D.kaart.soortOp, straatRichting: D.straatRichting };
    for (const stopPop of STOPS) for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng('postbank', gebied, cp.seq, klasse, seed);
      const staanS = Math.round(r.range(180, 900)), stop010 = r.range(0, 10), stopM = stopPop === '0–10' ? stop010 : stopPop;
      const b = postBezoek({ ...opts, seed: `${gebied}-${cp.seq}-${seed}`, staanS, stopM });
      const e = speel(maakAanwezigheid({ post, A }), b.fixes);
      const aan = e.filter((x) => x.soort === 'aangekomen'), weg = e.filter((x) => x.soort === 'weg');
      const teVroeg = weg.some((x) => x.bevestigdOp < b.vertrek);
      let fout = null;
      if (aan.length === 1 && weg.length === 1) fout = ((weg[0].at - aan[0].at) - (b.waar.uit - b.waar.in)) / 1000;
      rijen.push({ soort: 'staan', stopPop, gebied, klasse, aan: aan.length, weg: weg.length, teVroeg, fout,
        soortPost: D.kaart.soortOp(cp.lat, cp.lon) });
    }
    for (const langsM of LANGS) for (let seed = 1; seed <= LANGS_SEEDS; seed++) {
      const b = postBezoek({ ...opts, seed: `${gebied}-${cp.seq}-langs-${seed}`, langsM });
      const e = speel(maakAanwezigheid({ post, A }), b.fixes);
      rijen.push({ soort: 'langs', gebied, klasse, langsM, aan: e.filter((x) => x.soort === 'aangekomen').length });
    }
  }
}

// Bos-populatie: alles bos (omgevingSoort 'bos'), een vaste post, per klasse × stopafstand BOS_SEEDS keer 3–15 min staan.
const BOS_POST = { lat: 52.215, lon: 5.869, straalM: STRAAL };
for (const klasse of KLASSEN_LIJST) for (const stopPop of STOPS) for (let seed = 1; seed <= BOS_SEEDS; seed++) {
  const r = rng('postbank-bos', klasse, seed);
  const staanS = Math.round(r.range(180, 900)), stop010 = r.range(0, 10), stopM = stopPop === '0–10' ? stop010 : stopPop;
  const b = postBezoek({ post: BOS_POST, straalM: STRAAL, klasse, omgevingSoort: 'bos', seed: `bos-${seed}`, staanS, stopM });
  const e = speel(maakAanwezigheid({ post: BOS_POST, A }), b.fixes);
  const aan = e.filter((x) => x.soort === 'aangekomen'), weg = e.filter((x) => x.soort === 'weg');
  rijen.push({ soort: 'bos', stopPop, klasse, aan: aan.length, teVroeg: weg.some((x) => x.bevestigdOp < b.vertrek),
    fout: aan.length === 1 && weg.length === 1 ? ((weg[0].at - aan[0].at) - (b.waar.uit - b.waar.in)) / 1000 : null });
}

const q = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pc = (a, n) => (n ? `${((100 * a) / n).toFixed(1).replace('.', ',')} % (${a}/${n})` : '–');
function samen(filter) {
  const st = rijen.filter((x) => x.soort === 'staan' && x.stopPop === '0–10' && filter(x)), la = rijen.filter((x) => x.soort === 'langs' && filter(x));
  const f = st.filter((x) => x.fout != null).map((x) => Math.abs(x.fout));
  const gt = st.filter((x) => x.fout != null).map((x) => x.fout);
  return { n: st.length, nooit: pc(st.filter((x) => x.aan === 0).length, st.length), meer: pc(st.filter((x) => x.aan > 1).length, st.length),
    teVroeg: pc(st.filter((x) => x.teVroeg).length, st.length), vals: pc(la.filter((x) => x.aan > 0).length, la.length),
    vals20: pc(la.filter((x) => x.langsM === 20 && x.aan > 0).length, la.filter((x) => x.langsM === 20).length),
    mediaan: q(f, 0.5), p95: q(f, 0.95), mediaanTeken: q(gt, 0.5), nFout: f.length };
}
const r1 = (v) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const regel = (naam, s) => `| ${naam} | ${s.n} | ${s.nooit} | ${s.meer} | ${s.teVroeg} | ${s.vals} | ${s.vals20} | ${r1(s.mediaan)} | ${r1(s.p95)} | ${r1(s.mediaanTeken)} |`;
const kop = '| groep | staan (stop 0–10 m) | nooit aangekomen | > 1 aankomst | te vroeg weg | vals aangekomen (langs 0/10/20 m) | vals op 20 m | pauzefout mediaan (s) | p95 (s) | mediaan met teken (s) |\n|---|---|---|---|---|---|---|---|---|---|';
const out = ['### Per telefoonklasse', kop, ...KLASSEN_LIJST.map((k) => regel(k, samen((x) => x.klasse === k))), regel('**alles**', samen(() => true)),
  '', '### Per omgeving', kop, ...GEBIEDEN.map((g) => regel(g, samen((x) => x.gebied === g))),
  '', '### Per omgeving × klasse (pauzefout mediaan / p95 in s)', `| omgeving | ${KLASSEN_LIJST.join(' | ')} |`, `|---|${KLASSEN_LIJST.map(() => '---').join('|')}|`,
  ...GEBIEDEN.map((g) => `| ${g} | ${KLASSEN_LIJST.map((k) => { const s = samen((x) => x.gebied === g && x.klasse === k); return `${r1(s.mediaan)} / ${r1(s.p95)}`; }).join(' | ')} |`)];
const nooit = (f, pop) => { const st = rijen.filter((x) => x.soort === 'staan' && x.stopPop === pop && f(x)); return pc(st.filter((x) => x.aan === 0).length, st.length); };
const fout = (f, pop) => { const xs = rijen.filter((x) => x.soort === 'staan' && x.stopPop === pop && x.fout != null && f(x)).map((x) => Math.abs(x.fout)); return `${r1(q(xs, 0.5))} / ${r1(q(xs, 0.95))}`; };
const kopN = `| groep | ${STOPS.map((p) => `nooit aangekomen, stop ${p} m`).join(' | ')} | pauzefout stop 25 m (mediaan / p95 s) |
|---|${STOPS.map(() => '---').join('|')}|---|`;
const rN = (naam, f) => `| ${naam} | ${STOPS.map((p) => nooit(f, p)).join(' | ')} | ${fout(f, 25)} |`;
out.push('', '### Nooit aangekomen per afstand van het stoppunt tot het midden (straal 30 m)', '', 'Per telefoonklasse:', '', kopN,
  ...KLASSEN_LIJST.map((k) => rN(k, (x) => x.klasse === k)), rN('**alles**', () => true), '', 'Per omgeving:', '', kopN,
  ...GEBIEDEN.map((g) => rN(g, (x) => x.gebied === g)), '', 'Per omgeving × klasse, stop 25 m:', '', `| omgeving | ${KLASSEN_LIJST.join(' | ')} |`, `|---|${KLASSEN_LIJST.map(() => '---').join('|')}|`,
  ...GEBIEDEN.map((g) => `| ${g} | ${KLASSEN_LIJST.map((k) => nooit((x) => x.gebied === g && x.klasse === k, 25)).join(' | ')} |`));
const pop = (srt, f) => rijen.filter((x) => x.soort === srt && f(x));
const bosCel = (k, p) => { const st = pop('bos', (x) => x.klasse === k && x.stopPop === p); const xs = st.filter((x) => x.fout != null).map((x) => Math.abs(x.fout));
  return `${pc(st.filter((x) => x.aan === 0).length, st.length)}; ${r1(q(xs, 0.5))} / ${r1(q(xs, 0.95))}`; };
out.push('', `### Alles bos (${BOS_SEEDS} seeds per klasse per afstand): nooit aangekomen; pauzefout mediaan / p95 (s)`, '',
  `| klasse | ${STOPS.map((p) => `stop ${p} m`).join(' | ')} |`, `|---|${STOPS.map(() => '---').join('|')}|`,
  ...KLASSEN_LIJST.map((k) => `| ${k} | ${STOPS.map((p) => bosCel(k, p)).join(' | ')} |`));
out.push('', '### Te vroeg weg en > 1 aankomst per stopafstand (bank + bos)', '', `| | ${STOPS.map((p) => `stop ${p} m`).join(' | ')} |`, `|---|${STOPS.map(() => '---').join('|')}|`,
  `| te vroeg weg | ${STOPS.map((p) => { const st = rijen.filter((x) => (x.soort === 'staan' || x.soort === 'bos') && x.stopPop === p); return pc(st.filter((x) => x.teVroeg).length, st.length); }).join(' | ')} |`,
  `| > 1 aankomst | ${STOPS.map((p) => { const st = rijen.filter((x) => (x.soort === 'staan' || x.soort === 'bos') && x.stopPop === p); return pc(st.filter((x) => x.aan > 1).length, st.length); }).join(' | ')} |`);
console.log(`AANWEZIG = ${JSON.stringify(A)}
`);
console.log(out.join('\n'));
console.log(`\n${rijen.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (JSON_UIT) writeFileSync(JSON_UIT, JSON.stringify(rijen));
