#!/usr/bin/env node
// Na de eindreview van ronde 5 (2026-12-07): de knop "Alles met kans ≥ X % overnemen" opnieuw gemeten met de huidige app-volgorde
// (statusesFrom na fix I-1: voorstel-hits in routevolgorde, begrensd door live hits), bij verschillende drempels X.
// Zelfde bank, fixes, telling en meetlat als Taak 7 en Taak 10 (meetlat uit wegennet-bank.js, criterium 6 = app-volgorde).
//   uit                 live, productiegedrag zonder risicostraal (referentie)
//   risico              live met +10 m bij "hoog" (risicoStraal, in de app standaard aan)
//   c+ m1 / risico+ m1  basis ∪ alle voorstellen m1 (bovengrens: leiding keurt alles goed)
//   cK<X>+ m1           uit ∪ voorstellen met kans ≥ X
//   risicoK<X>+ m1      risico ∪ voorstellen met kans ≥ X (zoals de app in productie zou draaien)
//   node scripts/onderzoek/drempel-bank.js [--seeds 20] [--werkers 4] [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3]
//   node scripts/onderzoek/drempel-bank.js --rapport uit.json
import { writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, telt } from '../simulatie/run.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { adapterTelling } from './hmm-bank.js';
import { voorstellenVoorTeam } from '../../server/logic/voorstellen.js';
import { klassenVoor } from './voorstellen-bank.js';
import { uitkomstGelopen } from './overslaan.js';
import { unie, statussen, meetlat, rapport, commitInfo } from './wegennet-bank.js';

export const DREMPELS = [0.5, 0.7, 0.8, 0.9, 0.95, 0.99];
const pct = (t) => Math.round(t * 100);
export const NAMEN = ['uit', 'c+ m1', ...DREMPELS.map((t) => `cK${pct(t)}+ m1`), 'risico', 'risico+ m1', ...DREMPELS.map((t) => `risicoK${pct(t)}+ m1`)];

let refMods = null;
/** Zelfde wrapper als voorstellen-bank.js en wegennet-bank.js: replaceCheckpoints schrijft `risico` niet. */
const mods = (tmp) => (refMods ??= laadVariant(VARIANTEN[REFERENTIE], tmp).then((M) => ({ ...M, createRepo: (db) => {
  const repo = M.createRepo(db);
  const vervang = repo.replaceCheckpoints;
  repo.replaceCheckpoints = (hikeId, cps) => {
    vervang(hikeId, cps);
    const klasse = new Map(cps.map((c) => [c.seq, c.risico ?? null]));
    for (const c of repo.listCheckpoints(hikeId)) if (klasse.get(c.seq)) repo.updateCheckpoint(c.id, { risico: klasse.get(c.seq) });
  };
  return repo;
} })));

export async function drempelJob({ gebied, padNr, seed, klassen, tmp = tmpdir() }) {
  const D = gebiedD(gebied);
  const run = maakRun(D, padNr, seed);
  const Mo = await mods(tmp);
  const meetSettings = { ...Mo.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const kl = klassenVoor(D);
  const cpsUit = D.cps.map((c) => ({ ...c, risico: null }));
  const cpsRisico = D.cps.map((c) => ({ ...c, risico: kl.get(c.seq) }));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const wsVan = new Map(D.cps.map((c, i) => [c.seq, ws[i]]));
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const sim = (cps, risicoStraal) => draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps, settings: { gpsAdaptief: false, risicoStraal }, teams: [{ fixes }] })[0];
    const live = { uit: sim(cpsUit, false), risico: sim(cpsRisico, true) };
    const rRef = live.uit;
    const v = {}; const hitsVan = {};
    const tel = (hits, ms) => adapterTelling(D, run, rRef, hits, meetSettings, { ms });
    for (const b of ['uit', 'risico']) { v[b] = tel(live[b].hits, live[b].ms); hitsVan[b] = live[b].hits; }
    for (const [basis, prefix] of [['uit', 'c'], ['risico', 'risico']]) {
      const t0 = performance.now();
      const { voorstellen } = voorstellenVoorTeam({ cps: D.cps, fixes, hits: live[basis].hits.map((h) => ({ checkpointSeq: h.seq })) });
      const ms = performance.now() - t0;
      const vs = voorstellen.map((p) => ({ seq: p.seq, at: p.at, kans: p.kans, bron: 'voorstel' }));
      const bs = new Set(live[basis].hits.map((h) => h.seq));
      const nieuw = vs.filter((p) => !bs.has(p.seq));
      const varianten = [[prefix === 'c' ? 'c+ m1' : 'risico+ m1', () => true], ...DREMPELS.map((t) => [`${prefix}K${pct(t)}+ m1`, (p) => p.kans >= t])];
      for (const [naam, ok] of varianten) {
        const gekozen = nieuw.filter(ok);
        const hits = unie(live[basis].hits, gekozen);
        const t = (w) => gekozen.filter((p) => wsVan.get(p.seq) === w).length;
        v[naam] = tel(hits, live[basis].ms);
        // open = voorstellen die leiding nog met de hand moet beoordelen (onder de drempel)
        v[naam].vs = { n: gekozen.length, fout: t('n'), g: t('g'), w: t('w'), o: t('o'), open: nieuw.length - gekozen.length, openFout: nieuw.filter((p) => !ok(p) && wsVan.get(p.seq) === 'n').length, msAchteraf: ms };
        hitsVan[naam] = hits;
      }
    }
    for (const [n, x] of Object.entries(v)) {
      const st = statussen(D.cps.length, hitsVan[n]);
      x.uitkomst = uitkomstGelopen(st.app, ws); x.uitkomstTijd = uitkomstGelopen(st.tijd, ws);
      const hs = new Set(x.hits); x.alleenRef = v.uit.hits.filter((s) => !hs.has(s)).length;
    }
    uit.push({ bron: 'bank', gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), ws, nFix: fixes.length,
      duurS: (fixes.at(-1).ts - fixes[0].ts) / 1000, v });
  }
  return uit;
}

async function draai({ gebieden, klassen, paden, seeds, werkers, tmp, voortgang }) {
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seeds) jobs.push({ gebied, padNr, seed, klassen, tmp });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await drempelJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { drempelbank: true } }));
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

const nl = (x, d = 2) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
/** Extra tabel per drempel: hoeveel voorstellen de knop overneemt en hoeveel er voor handwerk blijven. */
export function drempelTabel(json) {
  const rs = json.resultaten.filter(telt);
  const M = meetlat(rs, NAMEN);
  const out = ['| variant | overgenomen (fout) | blijft open voor leiding (waarvan niet gelopen) | gemist % | afgekeurd terwijl gelopen % (app) | Δ t.o.v. uit (pp) | crit. 1–6 |', '|---|---|---|---|---|---|---|'];
  const ok = (b) => (b == null ? '–' : b ? '✔' : '✘');
  for (const n of NAMEN.filter((x) => M[x])) {
    const m = M[n]; const vs = rs.map((r) => r.v[n].vs).filter(Boolean);
    const som = (k) => vs.reduce((a, x) => a + (x[k] ?? 0), 0);
    out.push(`| ${n} | ${vs.length ? `${som('n')} (${som('fout')})` : '–'} | ${vs.length ? `${som('open')} (${som('openFout')})` : '–'} | ${nl(m.s.gemist.p * 100)} | ${m.af ? nl(m.af.aandeel.p * 100) : '–'} | ${n === 'uit' || !m.af ? '–' : `${nl(m.af.verschil.p * 100)} (${nl(m.af.verschil.lo * 100)} tot ${nl(m.af.verschil.hi * 100)})`} | ${[1, 2, 3, 4, 5, 6].map((k) => ok(m.c[k])).join(' ')} |`);
  }
  return out.join('\n');
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function main() {
  if (arg('rapport')) { const j = JSON.parse(readFileSync(arg('rapport'), 'utf8')); console.log(drempelTabel(j)); console.log(''); console.log(rapport(j, NAMEN)); return; }
  const lijst = (k, d) => (arg(k) ? arg(k).split(',') : d);
  const n = Number(arg('seeds', 20));
  const opts = { gebieden: lijst('gebieden', GEBIEDEN), klassen: lijst('klassen', KLASSEN_LIJST), paden: lijst('paden', PADEN_LIJST).map(Number),
    seeds: Array.from({ length: n }, (_, i) => i + 1), werkers: Math.min(4, Number(arg('werkers', 4))), tmp: arg('tmp', tmpdir()) };
  const t0 = performance.now();
  const res = await draai({ ...opts, voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  writeFileSync(arg('json', 'drempel-bank.json'), JSON.stringify({ commit: commitInfo(), cmd: `node scripts/onderzoek/drempel-bank.js ${process.argv.slice(2).join(' ')}`.trim(), sec, ...opts, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.drempelbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await drempelJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
