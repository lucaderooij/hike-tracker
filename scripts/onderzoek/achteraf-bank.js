#!/usr/bin/env node
// Ronde 4 Taak 9: achteraf corrigeren op de simulatiebank. Zelfde adapter als Taak 8 (adapterTelling uit hmm-bank.js): elke methode krijgt
// EXACT dezelfde fix-array als de referentie en wordt met dezelfde meet()/compact() geteld. Per run (gebied × pad × seed × klasse):
//  (a) uit (live, referentie) en aan (gpsAdaptief, ter vergelijking)
//  (b) bijna-live: m2 live30 / live60 / live120 (HMM hmm+gang+offroad uit Taak 8)
//  (c) live voorzichtig + voorstel achteraf: `c+ mX` = uit ∪ toevoegingen van mX (leiding neemt alles over, bovengrens);
//      `c± mX` = ook schrappingen overgenomen; `cK mX` = alleen voorstellen met kans ≥ 0,9 (toevoegen) of ≤ 0,1 (schrappen).
//      Per c-variant ook de werklast: voorstellen (+/−) en hoeveel daarvan fout zijn (grondwaarheid).
//  (d) alleen achteraf: `mX achteraf` (m1 Kalman-smoother, m2 HMM, m3 kans, m4 combinatie).
//   node scripts/onderzoek/achteraf-bank.js [--seeds 20] [--snel] [--werkers 6] [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3]
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, SNEL } from '../simulatie/run.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { ROOT } from '../simulatie/omgevingen.js';
import { adapterTelling, graafVoor } from './hmm-bank.js';
import { hmmAfstrepen, HMM_VARIANTEN, VERTRAGINGEN } from './hmm-afstrepen.js';
import { scoreGebied } from './risicoscore.js';
import { achteraf, ACHTERAF } from './achteraf.js';

export const K_DREMPEL = { toevoegen: 0.9, schrappen: 0.1 }; // vooraf vastgelegd (DECISIONS ronde 4 taak 9)
// c+ = live ∪ alle toevoegingen; c± = ook alle schrappingen; cK+ = alleen toevoegingen met kans ≥ 0,9; cK− = cK+ plus schrappingen met
// kans ≤ 0,1 (in de volle run van 2026-12-06 heette die 'cK'); a+ = `aan` (live met adaptief) ∪ alle toevoegingen (fixronde 1).
export const C_METHODES = { 'c+': ['m1', 'm2', 'm3', 'm4'], 'c±': ['m3', 'm4'], 'cK+': ['m1', 'm3', 'm4'], 'cK−': ['m1', 'm3', 'm4'], 'a+': ['m1', 'm3'] };

const risicoCache = new Map();
const risicoVoor = (naam) => { if (!risicoCache.has(naam)) risicoCache.set(naam, new Map(scoreGebied(naam).map((c) => [c.seq, c.klasse]))); return risicoCache.get(naam); };
const modCache = new Map();
const mods = (naam, tmp) => { if (!modCache.has(naam)) modCache.set(naam, laadVariant(VARIANTEN[naam], tmp)); return modCache.get(naam); };

/** Voorstellen t.o.v. live: toevoegen = methode wel, live niet; schrappen = live wel, methode niet. kans uit het oordeel. */
export function voorstellen(liveHits, methodeHits, oordeel) {
  const L = new Set(liveHits.map((h) => h.seq)), A = new Set(methodeHits.map((h) => h.seq));
  const kans = new Map(oordeel.map((o) => [o.seq, o.kans]));
  return { plus: [...A].filter((s) => !L.has(s)).map((seq) => ({ seq, kans: kans.get(seq) })), min: [...L].filter((s) => !A.has(s)).map((seq) => ({ seq, kans: kans.get(seq) })) };
}

/**
 * Eindresultaat van variant (c) met de overgenomen voorstellen. soort: 'c+' / 'a+' (alle toevoegingen), 'c±' (ook alle schrappingen),
 * 'cK+' (alleen toevoegingen met kans ≥ 0,9), 'cK−' (cK+ plus schrappingen met kans ≤ 0,1). → { hits, plus, min }
 */
export function combineer(liveHits, methodeHits, vs, soort) {
  const zeker = soort === 'cK+' || soort === 'cK−';
  const plus = zeker ? vs.plus.filter((v) => v.kans >= K_DREMPEL.toevoegen) : vs.plus;
  const min = soort === 'c±' ? vs.min : soort === 'cK−' ? vs.min.filter((v) => v.kans <= K_DREMPEL.schrappen) : [];
  const weg = new Set(min.map((v) => v.seq)), bij = new Set(plus.map((v) => v.seq));
  return { hits: [...liveHits.filter((h) => !weg.has(h.seq)), ...methodeHits.filter((h) => bij.has(h.seq))].sort((a, b) => a.at - b.at), plus, min };
}

export async function achterafJob({ gebied, padNr, seed, klassen, refs = ['uit', 'aan'], tmp = tmpdir(), metM2 = true }) {
  const D = gebiedD(gebied);
  const run = maakRun(D, padNr, seed);
  const ref = await mods(REFERENTIE, tmp);
  const meetSettings = { ...ref.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const G = metM2 ? graafVoor(D).G : null;
  const risico = risicoVoor(gebied);
  const cps = D.cps.map((c) => ({ ...c, risico: risico.get(c.seq) ?? null }));
  const cpSoort = D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const wsVan = new Map(D.cps.map((c, i) => [c.seq, ws[i]]));
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const v = {}; let rRef = null; const rLive = {};
    for (const naam of [REFERENTIE, ...refs.filter((n) => n !== REFERENTIE)]) {
      const Mo = await mods(naam, tmp);
      const r = draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { ...VARIANTEN[naam].settings }, teams: [{ fixes }] })[0];
      if (naam === REFERENTIE) rRef = r;
      rLive[naam] = r.hits;
      v[naam] = adapterTelling(D, run, r, r.hits, meetSettings);
    }
    // één HMM-pass levert m2 achteraf en de bijna-live-vertragingen
    const h = G ? hmmAfstrepen(G, fixes, cps, { ...HMM_VARIANTEN['hmm+gang+offroad'] }) : null;
    // zonder wegennet: m2-varianten vallen terug op de referentie (zoals hmm-bank.js) en worden geteld; in de volle run nooit gebeurd
    for (const L of VERTRAGINGEN) v[`m2 live${L}`] = h ? adapterTelling(D, run, rRef, h[`live${L}`], meetSettings, { ms: h.ms }) : { ...v[REFERENTIE], zonderWegennet: true };
    const a = achteraf({ cps, fixes, G: null, metM2: h ? { hits: h.achteraf, ms: h.ms } : null, alleOordelen: true });
    const res = a.methodes, oordeel = a.oordelen;
    for (const m of ['m1', 'm2', 'm3', 'm4']) v[`${m} achteraf`] = res[m] ? adapterTelling(D, run, rRef, res[m].hits, meetSettings, { ms: res[m].ms }) : { ...v[REFERENTIE], zonderWegennet: true };
    for (const [soort, ms] of Object.entries(C_METHODES)) for (const m of ms) {
      if (!res[m]) { v[`${soort} ${m}`] = { ...v[REFERENTIE], zonderWegennet: true, vs: { p: 0, m: 0, pf: 0, mf: 0, po: 0, mo: 0 } }; continue; }
      const basis = soort === 'a+' ? rLive.aan : rRef.hits;
      const vs = voorstellen(basis, res[m].hits, oordeel[m]);
      const { hits, plus, min } = combineer(basis, res[m].hits, vs, soort);
      const x = adapterTelling(D, run, rRef, hits, meetSettings, { ms: res[m].ms });
      // werklast: aantal voorstellen en hoeveel fout (toevoegen bij 'n', schrappen bij 'g'); 'o' = onbeslist (10–30 m)
      x.vs = { p: plus.length, m: min.length, pf: plus.filter((q) => wsVan.get(q.seq) === 'n').length, mf: min.filter((q) => wsVan.get(q.seq) === 'g').length,
        po: plus.filter((q) => wsVan.get(q.seq) === 'o').length, mo: min.filter((q) => wsVan.get(q.seq) === 'o').length };
      v[`${soort} ${m}`] = x;
    }
    const rv = v[REFERENTIE];
    for (const x of Object.values(v)) { const hs = new Set(x.hits); x.alleenRef = rv.hits.filter((s) => !hs.has(s)).length; }
    uit.push({ gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), cpSoort, cpRisico: cps.map((c) => c.risico), ws,
      gaten: run.gaten.length, nFix: fixes.length, duurS: (fixes.at(-1).ts - fixes[0].ts) / 1000, gepasseerd: run.wh.filter((w) => w.status === 'gepasseerd').length, v });
  }
  return uit;
}

export async function draaiAchterafBank({ seeds = 20, deelset = {}, werkers = 6, tmp = tmpdir(), voortgang, ...opts } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const gebieden = deelset.gebieden ?? GEBIEDEN, klassen = deelset.klassen ?? KLASSEN_LIJST, paden = deelset.paden ?? PADEN_LIJST;
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ gebied, padNr, seed, klassen, tmp, ...opts });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await achterafJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { achterafbank: true } }));
  try {
    await new Promise((ok, fout) => {
      let volgende = 0, klaar = 0;
      const geef = (w) => { if (volgende < jobs.length) { const i = volgende++; w.postMessage({ i, job: jobs[i] }); } };
      for (const w of ws) {
        w.on('message', ({ i, r, err }) => {
          if (err) return fout(new Error(err));
          res[i] = r; klaar++; voortgang?.(klaar, jobs.length);
          if (klaar === jobs.length) ok(); else geef(w);
        });
        w.on('error', fout); geef(w);
      }
    });
  } finally { await Promise.all(ws.map((w) => w.terminate())); }
  return res.flat();
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function main() {
  const snel = process.argv.includes('--snel');
  const n = Number(arg('seeds', snel ? SNEL.seeds : 20)), seed0 = Number(arg('seed', 1));
  const seeds = Array.from({ length: n }, (_, i) => seed0 + i);
  const lijst = (k, d) => (arg(k) ? arg(k).split(',') : d);
  const deelset = { gebieden: lijst('gebieden', GEBIEDEN), klassen: lijst('klassen', snel ? SNEL.klassen : KLASSEN_LIJST), paden: lijst('paden', PADEN_LIJST).map(Number) };
  const tmp = arg('tmp', tmpdir()), werkers = Number(arg('werkers', 6));
  let commit = null;
  try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server scripts/simulatie scripts/onderzoek', { cwd: ROOT }).toString().trim()) commit += ' + niet-gecommitte wijzigingen'; } catch { /* geen git */ }
  const t0 = performance.now();
  const res = await draaiAchterafBank({ seeds, deelset, werkers, tmp, metM2: !process.argv.includes('--zonder-m2'),
    voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/achteraf-bank.js ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'achteraf-bank.json'), JSON.stringify({ commit, cmd, seeds, werkers, sec, params: ACHTERAF, kDrempel: K_DREMPEL, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.achterafbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await achterafJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
