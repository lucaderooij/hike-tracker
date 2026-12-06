#!/usr/bin/env node
// Ronde 4 Taak 10: andere mogelijkheden op de simulatiebank (adapter zoals Taak 8/9). Per run (gebied × pad × seed × klasse):
//  - uit (referentie, één telefoon = telefoon 1) en aan (ter vergelijking): draaiHike op de fixes van telefoon 1;
//  - optie 1, twee telefoons: telefoon 2 loopt hetzelfde ware pad met eigen ruis (seed + 1000). Paren: `gelijk` (zelfde klasse),
//    `mix` (MIX in tweeTelefoons.js), `gedeeld` (zelfde klasse, ρ = 0,5 gedeelde fout). Samenvoegen: samen / liegt / gem;
//    de samengevoegde stroom gaat door de live referentie (`uit`) en wordt geteld met dezelfde meet()/compact() (adapterTelling);
//  - optie 2, kalibratie: factor uit 60 s stilstaan op de start; accuracy × factor door `uit` (kalib) en `aan` (kalib aan).
// Klok en meldingen tellen per variant uit de eigen draaiHike-uitvoer (de grondwaarheid hangt alleen van het ware pad af).
//   node scripts/onderzoek/andere-bank.js [--seeds 20] [--snel] [--werkers 6] [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3]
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
import { adapterTelling } from './hmm-bank.js';
import { TWEE, MIX, tweedeTelefoon, samen, liegt, gemiddeld } from './tweeTelefoons.js';
import { KALIB, factor, pasToe, kalibratieFixes } from './kalibratie.js';

const modCache = new Map();
const mods = (naam, tmp) => { if (!modCache.has(naam)) modCache.set(naam, laadVariant(VARIANTEN[naam], tmp)); return modCache.get(naam); };

/** Varianten (naam → hoe de fixes ontstaan). 'triviaal' = de fixes van telefoon 1 zelf door `uit` (identiteitstest van de adapter). */
export const OPTIES = ['gelijk samen', 'gelijk liegt', 'gelijk gem', 'mix samen', 'mix liegt', 'mix gem', 'gedeeld gem', 'kalib', 'kalib aan'];

export async function andereJob({ gebied, padNr, seed, klassen, opties = OPTIES, refs = ['uit', 'aan'], tmp = tmpdir() }) {
  const D = gebiedD(gebied);
  const run = maakRun(D, padNr, seed);
  const ref = await mods(REFERENTIE, tmp);
  const meetSettings = { ...ref.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const cpSoort = D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const draai = async (naam, fixes) => {
    const Mo = await mods(naam, tmp);
    return draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { ...VARIANTEN[naam].settings }, teams: [{ fixes }] })[0];
  };
  // adapter: telling met de eigen run-uitvoer (klok, meldingen, ms) van de variant; zelfde meet()/compact() als de bank
  const tel = (r) => adapterTelling(D, run, r, r.hits, meetSettings);
  const uit = [];
  for (const klasse of klassen) {
    const f1 = run.fixesVoor(klasse);
    const v = {}; const extra = {};
    for (const naam of [REFERENTIE, ...refs.filter((n) => n !== REFERENTIE)]) v[naam] = tel(await draai(naam, f1));
    const f2 = {};
    const tweede = (soort) => (f2[soort] ??= tweedeTelefoon(D, run, { gebied, padNr, seed, klasse: soort === 'mix' ? MIX[klasse] : klasse, fixes1: f1,
      rho: soort === 'gedeeld' ? TWEE.RHO_GEDEELD : 0 }));
    let kal = null;
    for (const o of opties) {
      if (o === 'triviaal') { v[o] = tel(await draai(REFERENTIE, f1)); continue; }
      if (o.startsWith('kalib')) {
        kal ??= (() => { const k = kalibratieFixes(D, { gebied, padNr, seed, klasse }); return factor(k.fixes, k.punt); })();
        extra.kalib = { f: +kal.factor.toFixed(3), ruw: kal.ruw == null ? null : +kal.ruw.toFixed(3), begrensd: kal.begrensd };
        v[o] = tel(await draai(o === 'kalib aan' ? 'aan' : REFERENTIE, pasToe(f1, kal.factor)));
        continue;
      }
      const [paar, wijze] = o.split(' ');
      const b = tweede(paar);
      const s = wijze === 'samen' ? { fixes: samen(f1, b), oneens: null } : wijze === 'liegt' ? liegt(f1, b) : gemiddeld(f1, b);
      v[o] = tel(await draai(REFERENTIE, s.fixes));
      v[o].oneens = s.oneens; v[o].nIn = s.fixes.length;
    }
    const rv = v[REFERENTIE];
    for (const x of Object.values(v)) { const hs = new Set(x.hits); x.alleenRef = rv.hits.filter((s) => !hs.has(s)).length; }
    uit.push({ gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), cpSoort, ws, gaten: run.gaten.length,
      nFix: f1.length, gepasseerd: run.wh.filter((w) => w.status === 'gepasseerd').length, ...extra, v });
  }
  return uit;
}

export async function draaiAndereBank({ seeds = 20, deelset = {}, werkers = 6, tmp = tmpdir(), voortgang, ...opts } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const gebieden = deelset.gebieden ?? GEBIEDEN, klassen = deelset.klassen ?? KLASSEN_LIJST, paden = deelset.paden ?? PADEN_LIJST;
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ gebied, padNr, seed, klassen, tmp, ...opts });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await andereJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { anderebank: true } }));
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
  const res = await draaiAndereBank({ seeds, deelset, werkers, tmp, opties: lijst('opties', OPTIES),
    voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/andere-bank.js ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'andere-bank.json'), JSON.stringify({ commit, cmd, seeds, werkers, sec, twee: TWEE, mix: MIX, kalib: KALIB, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.anderebank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await andereJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
