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
import { maakAanwezigheid, AANWEZIG } from '../../server/logic/postAanwezig.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const A = { ...AANWEZIG, ...JSON.parse(arg('opties', '{}')) };
const SEEDS = Number(arg('seeds', 20)), POSTEN = Number(arg('posten', 4)), JSON_UIT = arg('json', null);
const STRAAL = 30, LANGS = [0, 10, 20];

const t0 = Date.now();
const rijen = [];
for (const gebied of GEBIEDEN) {
  const D = gebiedD(gebied);
  const cps = D.cps.filter((_, i) => i % Math.max(1, Math.floor(D.cps.length / POSTEN)) === 0).slice(0, POSTEN);
  for (const klasse of KLASSEN_LIJST) for (const cp of cps) {
    const post = { lat: cp.lat, lon: cp.lon, straalM: STRAAL };
    const opts = { post, straalM: STRAAL, klasse, omgevingSoort: D.kaart.soortOp, straatRichting: D.straatRichting };
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng('postbank', gebied, cp.seq, klasse, seed);
      const staanS = Math.round(r.range(180, 900)), stopM = r.range(0, 10);
      const b = postBezoek({ ...opts, seed: `${gebied}-${cp.seq}-${seed}`, staanS, stopM });
      const e = speel(maakAanwezigheid({ post, A }), b.fixes);
      const aan = e.filter((x) => x.soort === 'aangekomen'), weg = e.filter((x) => x.soort === 'weg');
      const teVroeg = weg.some((x) => x.bevestigdOp < b.vertrek);
      let fout = null;
      if (aan.length === 1 && weg.length === 1) fout = ((weg[0].at - aan[0].at) - (b.waar.uit - b.waar.in)) / 1000;
      rijen.push({ soort: 'staan', gebied, klasse, aan: aan.length, weg: weg.length, teVroeg, fout,
        soortPost: D.kaart.soortOp(cp.lat, cp.lon) });
    }
    for (const langsM of LANGS) for (let seed = 1; seed <= 2; seed++) {
      const b = postBezoek({ ...opts, seed: `${gebied}-${cp.seq}-langs-${seed}`, langsM });
      const e = speel(maakAanwezigheid({ post, A }), b.fixes);
      rijen.push({ soort: 'langs', gebied, klasse, langsM, aan: e.filter((x) => x.soort === 'aangekomen').length });
    }
  }
}

const q = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pc = (a, n) => (n ? `${((100 * a) / n).toFixed(1)} % (${a}/${n})` : '–');
function samen(filter) {
  const st = rijen.filter((x) => x.soort === 'staan' && filter(x)), la = rijen.filter((x) => x.soort === 'langs' && filter(x));
  const f = st.filter((x) => x.fout != null).map((x) => Math.abs(x.fout));
  const gt = st.filter((x) => x.fout != null).map((x) => x.fout);
  return { n: st.length, nooit: pc(st.filter((x) => x.aan === 0).length, st.length), meer: pc(st.filter((x) => x.aan > 1).length, st.length),
    teVroeg: pc(st.filter((x) => x.teVroeg).length, st.length), vals: pc(la.filter((x) => x.aan > 0).length, la.length),
    vals20: pc(la.filter((x) => x.langsM === 20 && x.aan > 0).length, la.filter((x) => x.langsM === 20).length),
    mediaan: q(f, 0.5), p95: q(f, 0.95), mediaanTeken: q(gt, 0.5), nFout: f.length };
}
const r1 = (v) => (v == null ? '–' : v.toFixed(1));
const regel = (naam, s) => `| ${naam} | ${s.n} | ${s.nooit} | ${s.meer} | ${s.teVroeg} | ${s.vals} | ${s.vals20} | ${r1(s.mediaan)} | ${r1(s.p95)} | ${r1(s.mediaanTeken)} |`;
const kop = '| groep | staan | nooit aangekomen | > 1 aankomst | te vroeg weg | vals aangekomen (langs 0/10/20 m) | vals op 20 m | pauzefout mediaan (s) | p95 (s) | mediaan met teken (s) |\n|---|---|---|---|---|---|---|---|---|---|';
const out = ['### Per telefoonklasse', kop, ...KLASSEN_LIJST.map((k) => regel(k, samen((x) => x.klasse === k))), regel('**alles**', samen(() => true)),
  '', '### Per omgeving', kop, ...GEBIEDEN.map((g) => regel(g, samen((x) => x.gebied === g))),
  '', '### Per omgeving × klasse (pauzefout mediaan / p95 in s)', `| omgeving | ${KLASSEN_LIJST.join(' | ')} |`, `|---|${KLASSEN_LIJST.map(() => '---').join('|')}|`,
  ...GEBIEDEN.map((g) => `| ${g} | ${KLASSEN_LIJST.map((k) => { const s = samen((x) => x.gebied === g && x.klasse === k); return `${r1(s.mediaan)} / ${r1(s.p95)}`; }).join(' | ')} |`)];
console.log(`AANWEZIG = ${JSON.stringify(A)}
`);
console.log(out.join('\n'));
console.log(`\n${rijen.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (JSON_UIT) writeFileSync(JSON_UIT, JSON.stringify(rijen));
