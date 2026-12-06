#!/usr/bin/env node
// Ronde 4 Taak 8: HMM-afstrepen op de simulatiebank (adapter). Per job (gebied × pad × seed) en telefoonklasse:
// - de referentie (`uit`, en `aan` ter vergelijking) draait zoals in run.js door de echte server-logica (draaiHike);
// - elke HMM-variant krijgt EXACT dezelfde fix-array (met ontvangsttijd rcv: live telt wanneer een fix bij de server aankomt) en levert
//   hits [{ seq, at }]; die gaan in de uitvoer van de referentierun (klok en meldingen blijven die van `uit`) door dezelfde meet() en
//   compact() als de bank. Zo is de telling (gemist, vals, alleen-referentie, vertraging) per definitie dezelfde functie.
// - Eén Viterbi-pass per (variant, run) levert de beslissingen voor achteraf en live 30/60/120 s.
//   node scripts/onderzoek/hmm-bank.js [--seeds 20] [--snel] [--werkers 3] [--json uit.json] [--params '{"SIGMA_M":15}'] [--osmfout]
//     [--varianten hmm,hmm+gang,hmm+gang+offroad] [--ref uit,aan] [--gebieden a,b] [--klassen T1,T2] [--paden 1,3]
//     [--psets '{"sigma-50":{"P":{"SIGMA_M":5}},"osm":{"osmFout":true}}']
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike, meet, rng } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, compact, offWaar, T0, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, SNEL } from '../simulatie/run.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { ROOT } from '../simulatie/omgevingen.js';
import { buildWalkGraph } from '../../server/services/walkGraph.js';
import { puntTotStuk, OP_ROUTE_M } from './parallelCheck.js';
import { bereidGraaf, hmmAfstrepen, HMM, HMM_VARIANTEN, MODI } from './hmm-afstrepen.js';

const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Adapter: hits van een beslisfunctie → dezelfde telling als de bank. rRef = uitvoer van draaiHike voor de referentie (klok, meldingen),
 * hits = [{ seq, at }], ms = rekentijd voor deze run (null → die van de referentie).
 */
export function adapterTelling(D, run, rRef, hits, meetSettings, { ms = null } = {}) {
  const r = { ...rRef, hits, ms: ms ?? rRef.ms };
  const st = r.clock.find((e) => e.type === 'start');
  const m = meet(D, run, r, meetSettings, run.wh);
  return { ...compact(m, hits.map((h) => h.seq), { startAt: st ? (st.at - T0) / 1000 : null, offWaar: offWaar(D, run, meetSettings) }), vt: m.vertraging.map(r1) };
}

// ---------- wegennet per gebied ----------
const graafCache = new Map();
export function graafVoor(D) {
  if (!graafCache.has(D.o.naam)) {
    const graph = buildWalkGraph(D.o.wegen);
    const G = bereidGraaf(graph, D.route);
    // routepositie (m langs de route) van wegstukken die op de route zelf liggen: voor de gesimuleerde OSM-fout
    const cum = [0]; for (const s of G.rs) cum.push(cum.at(-1) + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y));
    const opRoute = new Map();
    graph.edges.forEach(([a, b], e) => {
      const n = G.gangRS[e]; if (n < 0) return;
      const s = G.rs[n], A = G.xy[a], B = G.xy[b];
      if (puntTotStuk(A, s.a, s.b).d <= OP_ROUTE_M && puntTotStuk(B, s.a, s.b).d <= OP_ROUTE_M)
        opRoute.set(e, cum[n] + puntTotStuk({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, s.a, s.b).t * (cum[n + 1] - cum[n]));
    });
    graafCache.set(D.o.naam, { graph, G, opRoute });
  }
  return graafCache.get(D.o.naam);
}
/** Gesimuleerde OSM-fout: de wegstukken van de route 150 m tot 5 m vóór één echt gepasseerd checkpoint ontbreken. */
export function osmFout(D, run, seed, padNr) {
  const { graph, opRoute } = graafVoor(D);
  const kand = D.cps.map((c, i) => ({ c, i })).filter(({ i }) => run.wh[i].status === 'gepasseerd' && run.wh[i].sPass >= run.phoneOnS && D.cps[i].routeDistanceM > 200);
  if (!kand.length) return null;
  const { c } = kand[Math.floor(rng('osmfout', D.o.naam, padNr, seed).u() * kand.length)];
  const weg = new Set([...opRoute].filter(([, s]) => s >= c.routeDistanceM - 150 && s <= c.routeDistanceM - 5).map(([e]) => e));
  const g2 = { nodes: graph.nodes, edges: graph.edges.filter((_, e) => !weg.has(e)) };
  return { G: bereidGraaf(g2, D.route), seq: c.seq, weg: weg.size };
}

// ---------- één job ----------
const modCache = new Map();
const mods = (naam, tmp) => { if (!modCache.has(naam)) modCache.set(naam, laadVariant(VARIANTEN[naam], tmp)); return modCache.get(naam); };

/**
 * psets (gevoeligheid, OSM-fout): { naam: { P?, osmFout? } } → extra varianten `<variant> <modus> [naam]` met dezelfde referentierun.
 */
export async function hmmJob({ gebied, padNr, seed, klassen, refs = ['uit', 'aan'], varianten = Object.keys(HMM_VARIANTEN), P = {}, metOsmFout = false, psets = {}, tmp = tmpdir() }) {
  const D = gebiedD(gebied);
  const run = maakRun(D, padNr, seed);
  const ref = await mods(REFERENTIE, tmp);
  const meetSettings = { ...ref.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const PP = { ...HMM, ...P };
  let G = graafVoor(D).G, fout = null;
  if (metOsmFout || Object.values(psets).some((x) => x.osmFout)) fout = osmFout(D, run, seed, padNr);
  if (metOsmFout && fout) G = fout.G;
  const sets = [['', G, PP], ...Object.entries(psets).map(([n, x]) => [` [${n}]`, x.osmFout ? (fout ? fout.G : G) : G, { ...HMM, ...(x.P ?? {}) }])];
  const cpSoort = D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const v = {}; let rRef = null;
    for (const naam of [REFERENTIE, ...refs.filter((n) => n !== REFERENTIE)]) {
      const M = await mods(naam, tmp);
      const r = draaiHike(M, { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { ...VARIANTEN[naam].settings }, teams: [{ fixes }] })[0];
      if (naam === REFERENTIE) rRef = r;
      v[naam] = adapterTelling(D, run, r, r.hits, meetSettings);
    }
    for (const [suf, GG, PS] of sets) for (const naam of varianten) {
      const h = hmmAfstrepen(GG, fixes, D.cps, { ...HMM_VARIANTEN[naam], P: PS });
      for (const m of MODI) {
        // zonder wegennet: terugval op de referentie (zelfde hits)
        v[`${naam} ${m}${suf}`] = h ? adapterTelling(D, run, rRef, h[m], meetSettings, { ms: h.ms }) : { ...v[REFERENTIE] };
      }
    }
    const rv = v[REFERENTIE];
    for (const x of Object.values(v)) { const hs = new Set(x.hits); x.alleenRef = rv.hits.filter((s) => !hs.has(s)).length; }
    uit.push({ gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), cpSoort, ws, gaten: run.gaten.length,
      gepasseerd: run.wh.filter((w) => w.status === 'gepasseerd').length, osmFout: fout ? { seq: fout.seq, weg: fout.weg } : null, v });
  }
  return uit;
}

// ---------- pool ----------
export async function draaiHmmBank({ seeds = 20, deelset = {}, werkers = 3, tmp = tmpdir(), voortgang, ...opts } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const gebieden = deelset.gebieden ?? GEBIEDEN, klassen = deelset.klassen ?? KLASSEN_LIJST, paden = deelset.paden ?? PADEN_LIJST;
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ gebied, padNr, seed, klassen, tmp, ...opts });
  const volgorde = jobs.map((j, i) => i).sort((a, b) => (jobs[a].gebied === 'abcoude' ? 0 : 1) - (jobs[b].gebied === 'abcoude' ? 0 : 1) || a - b);
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (const i of volgorde) { res[i] = await hmmJob(jobs[i]); voortgang?.(i, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { hmmbank: true } }));
  try {
    await new Promise((ok, fout) => {
      let volgende = 0, klaar = 0;
      const geef = (w) => { if (volgende < volgorde.length) { const i = volgorde[volgende++]; w.postMessage({ i, job: jobs[i] }); } };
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
  const tmp = arg('tmp', tmpdir()), werkers = Number(arg('werkers', 3));
  let commit = null;
  try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server scripts/simulatie scripts/onderzoek', { cwd: ROOT }).toString().trim()) commit += ' + niet-gecommitte wijzigingen'; } catch { /* geen git */ }
  const t0 = performance.now();
  const res = await draaiHmmBank({ seeds, deelset, werkers, tmp, refs: lijst('ref', ['uit', 'aan']), varianten: lijst('varianten', Object.keys(HMM_VARIANTEN)),
    P: JSON.parse(arg('params', '{}')), metOsmFout: process.argv.includes('--osmfout'), psets: JSON.parse(arg('psets', '{}')),
    voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/hmm-bank.js ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'hmm-bank.json'), JSON.stringify({ commit, cmd, seeds, werkers, sec, params: { ...HMM, ...JSON.parse(arg('params', '{}')) }, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.hmmbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await hmmJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
