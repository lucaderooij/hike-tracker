#!/usr/bin/env node
// Ronde 5 Taak 7 (I12, I13, P13): voorstellen na de hike en de risicostraal op de simulatiebank, met de SERVERMODULES
// (server/logic/voorstellen.js en server/logic/risico.js) in plaats van de prototypes. Varianten en meetlat staan vooraf vast in
// docs/DECISIONS.md ("Ronde 5 Taak 7, Stap 1"). Elke variant krijgt per wandeling exact dezelfde fixes; de grondwaarheid (ws) hangt
// alleen af van het ware pad. Telling met adapterTelling (hmm-bank.js), zoals achteraf-bank.js in ronde 4.
//   uit        live, productiegedrag (risicoStraal uit, checkpoints zonder klasse)
//   risico     live met +10 m bij klasse "hoog" (klasse = server score(kenmerken()) op de vlakken van de bankfixture)
//   c+ m1      uit ∪ alle voorstellen van voorstellenVoorTeam (bovengrens: leiding keurt alles goed)
//   risico+ m1 risico ∪ alle voorstellen
//   cK+ m1     uit ∪ voorstellen met kans ≥ BULK_KANS (0,9)
//   node scripts/onderzoek/voorstellen-bank.js [--seeds 20] [--werkers 4] [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3]
//   node scripts/onderzoek/voorstellen-bank.js --rapport uit.json      → markdowntabellen voor het rapport
import { writeFileSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, samenvat, telt, ratioCI, wilson, cluster } from '../simulatie/run.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { ROOT } from '../simulatie/omgevingen.js';
import { adapterTelling } from './hmm-bank.js';
import { voorstellenVoorTeam, BULK_KANS, M1 } from '../../server/logic/voorstellen.js';
import { score, kenmerken, RISICO_EXTRA_M } from '../../server/logic/risico.js';
import { eindstatussen, uitkomstGelopen, telWandelingen } from './overslaan.js';

export const NAMEN = ['uit', 'risico', 'c+ m1', 'risico+ m1', 'cK+ m1'];

const klasseCache = new Map();
/** Risicoklasse per checkpoint met de servermodule op de vlakken van de bankfixture. */
export function klassenVoor(D) {
  if (!klasseCache.has(D.o.naam)) klasseCache.set(D.o.naam, new Map(D.cps.map((c) => [c.seq, score(kenmerken(c, D.o.vlakken)).klasse])));
  return klasseCache.get(D.o.naam);
}
let refMods = null;
/**
 * Servermodules van de referentie. draaiHike (archief) zet checkpoints met replaceCheckpoints, en die schrijft de kolom `risico`
 * niet (in de app zet bepaalRisico hem later met updateCheckpoint). Daarom zet deze wrapper de klasse er op dezelfde manier bij.
 */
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

export async function voorstellenJob({ gebied, padNr, seed, klassen, tmp = tmpdir() }) {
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
    const live = {
      uit: draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps: cpsUit, settings: { gpsAdaptief: false, risicoStraal: false }, teams: [{ fixes }] })[0],
      risico: draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps: cpsRisico, settings: { gpsAdaptief: false, risicoStraal: true }, teams: [{ fixes }] })[0],
    };
    const rRef = live.uit;
    const v = {};
    for (const naam of ['uit', 'risico']) v[naam] = adapterTelling(D, run, rRef, live[naam].hits, meetSettings, { ms: live[naam].ms });
    const vsVan = {}; const msVs = {};
    for (const basis of ['uit', 'risico']) {
      const t0 = performance.now();
      const { voorstellen } = voorstellenVoorTeam({ cps: D.cps, fixes, hits: live[basis].hits.map((h) => ({ checkpointSeq: h.seq })) });
      msVs[basis] = performance.now() - t0;
      vsVan[basis] = voorstellen;
    }
    const combi = { 'c+ m1': ['uit', () => true], 'risico+ m1': ['risico', () => true], 'cK+ m1': ['uit', (p) => p.kans >= BULK_KANS] };
    for (const [naam, [basis, ok]] of Object.entries(combi)) {
      const gekozen = vsVan[basis].filter(ok);
      const hits = [...live[basis].hits, ...gekozen.map((p) => ({ seq: p.seq, at: p.at }))].sort((a, b) => a.at - b.at);
      const x = adapterTelling(D, run, rRef, hits, meetSettings, { ms: live[basis].ms });
      const tel = (w) => gekozen.filter((p) => wsVan.get(p.seq) === w).length;
      x.vs = { n: gekozen.length, fout: tel('n'), g: tel('g'), w: tel('w'), o: tel('o'), k90: gekozen.filter((p) => p.kans >= BULK_KANS).length, msAchteraf: msVs[basis] };
      x.hitsAt = hits;
      v[naam] = x;
    }
    v.uit.hitsAt = live.uit.hits; v.risico.hitsAt = live.risico.hits;
    for (const x of Object.values(v)) {
      const hs = new Set(x.hits); x.alleenRef = v.uit.hits.filter((s) => !hs.has(s)).length;
      x.uitkomst = uitkomstGelopen(eindstatussen(D.cps.length, x.hitsAt), ws);
      delete x.hitsAt;
    }
    uit.push({ gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), cpSoort: D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon)),
      cpRisico: cpsRisico.map((c) => c.risico), ws, nFix: fixes.length, duurS: (fixes.at(-1).ts - fixes[0].ts) / 1000, v });
  }
  return uit;
}

export async function draaiVoorstellenBank({ seeds = 20, deelset = {}, werkers = 4, tmp = tmpdir(), voortgang } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const gebieden = deelset.gebieden ?? GEBIEDEN, klassen = deelset.klassen ?? KLASSEN_LIJST, paden = deelset.paden ?? PADEN_LIJST;
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ gebied, padNr, seed, klassen, tmp });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await voorstellenJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { voorstellenbank: true } }));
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

// ---------- rapport ----------
const nl = (x, d = 2) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pc = (c, d = 2) => (c.p == null ? '–' : `${nl(c.p * 100, d)} (${nl(c.lo * 100, d)}–${nl(c.hi * 100, d)})`);
const pd = (c) => `${c.p * 100 >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`;

/** Aandeel wandelingen met ≥ 1 afgekeurd terwijl gelopen, cluster-robuust interval (cluster = gebied|pad|seed) en gepaard verschil met uit. */
export function afgekeurdAandeel(rs, naam, ref = REFERENTIE) {
  const per = new Map();
  for (const r of rs) {
    const c = per.get(cluster(r)) ?? { x: 0, n: 0, d: 0 };
    const a = r.v[naam].uitkomst.afgekeurdGelopen ? 1 : 0, b = r.v[ref].uitkomst.afgekeurdGelopen ? 1 : 0;
    c.x += a; c.n++; c.d += a - b; per.set(cluster(r), c);
  }
  const cs = [...per.values()];
  return { aandeel: ratioCI(cs.map((c) => c.x), cs.map((c) => c.n)), verschil: ratioCI(cs.map((c) => c.d), cs.map((c) => c.n), false),
    wilson: wilson(rs.filter((r) => r.v[naam].uitkomst.afgekeurdGelopen).length, rs.length) };
}

/** Alle cijfers voor de meetlat per variant op een set wandelingen. */
export function meetlat(rs, namen = NAMEN) {
  const it = rs.map((r) => ({ r, soort: null }));
  const uit = samenvat(it, REFERENTIE);
  const perKlasse = (naam, k) => samenvat(rs.filter((r) => r.klasse === k).map((r) => ({ r, soort: null })), naam);
  return Object.fromEntries(namen.map((naam) => {
    const s = samenvat(it, naam);
    const vs = rs.map((r) => r.v[naam].vs).filter(Boolean);
    const som = (k) => vs.reduce((a, x) => a + x[k], 0);
    const eerlijk = ['T1', 'T2'].map((k) => { const a = perKlasse(naam, k), b = perKlasse(REFERENTIE, k);
      return { klasse: k, dGemistPP: (a.gemist.p - b.gemist.p) * 100, dValsPP: (a.vals.p - b.vals.p) * 100 }; });
    const af = afgekeurdAandeel(rs, naam);
    const tw = telWandelingen(rs.map((r) => r.v[naam].uitkomst));
    return [naam, { s, relGemist: uit.gemist.p ? (s.gemist.p - uit.gemist.p) / uit.gemist.p : null, eerlijk, af, tw,
      vs: vs.length ? { n: som('n'), fout: som('fout'), g: som('g'), w: som('w'), o: som('o'), k90: som('k90'), regelVanDrie: 3 / rs.reduce((a, r) => a + [...r.ws].filter((w) => w === 'n').length, 0) } : null }];
  }));
}

/** Rekentijd achteraf: ms per wandeling-seconde → schatting voor 150 patrouilles van 4 uur. */
export function rekentijd(rs) {
  const ms = rs.map((r) => r.v['c+ m1'].vs.msAchteraf), s = rs.reduce((a, r) => a + r.duurS, 0), tot = ms.reduce((a, b) => a + b, 0);
  const sorted = [...ms].sort((a, b) => a - b);
  return { msPerWandeling: tot / ms.length, mediaan: sorted[sorted.length >> 1], max: sorted.at(-1), msPerUur: (tot / s) * 3600, schatting150x4hS: ((tot / s) * 3600 * 4 * 150) / 1000 };
}

export function rapport(json) {
  const rs = json.resultaten.filter(telt);
  const M = meetlat(rs);
  const out = [];
  out.push(`Bron: commit ${json.commit}, ${json.cmd}, ${rs.length} wandelingen (telt), ${json.sec} s.`);
  out.push('', '| variant | gemist % (95 %-int.) | Δ gemist rel. | vals per 100 (95 %-int.) | Δ vals t.o.v. uit (per 100, 95 %-int.) | T1 Δ gemist / vals (pp) | T2 Δ gemist / vals (pp) | ms per fix (med.) | voorstellen (bij n / g / w / o) | ≥ 1 afgekeurd terwijl gelopen % (95 %-int.) | Δ t.o.v. uit (pp) |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [n, m] of Object.entries(M)) {
    const e = m.eerlijk.map((x) => `${nl(x.dGemistPP)} / ${nl(x.dValsPP)}`);
    out.push(`| ${n} | ${pc(m.s.gemist)} | ${n === 'uit' ? '–' : `${nl(m.relGemist * 100, 1)} %`} | ${pc(m.s.vals)} | ${n === 'uit' ? '–' : pd(m.s.dVals)} | ${e[0]} | ${e[1]} | ${nl(m.s.msFix, 3)} | ${m.vs ? `${m.vs.n} (${m.vs.fout} / ${m.vs.g} / ${m.vs.w} / ${m.vs.o})` : '–'} | ${pc(m.af.aandeel)} | ${n === 'uit' ? '–' : pd(m.af.verschil)} |`);
  }
  out.push('', `Regel van drie (0 fout bij N checkpoints met grondwaarheid n): bovengrens ${nl(M['c+ m1'].vs.regelVanDrie * 100, 4)} % per checkpoint.`);
  out.push('', '| variant | gelopen cps | gehaald | overgeslagen-goedgekeurd | overgeslagen-open | afgekeurd | open | wandelingen met ≥ 1 afgekeurd |', '|---|---|---|---|---|---|---|---|');
  for (const [n, m] of Object.entries(M)) { const t = m.tw; const g = t.gehaald + t.overgeslagenGoedgekeurd + t.overgeslagenOpen + t.afgekeurd + t.open;
    out.push(`| ${n} | ${g} | ${t.gehaald} | ${t.overgeslagenGoedgekeurd} | ${t.overgeslagenOpen} | ${t.afgekeurd} | ${t.open} | ${t.metAfgekeurd} / ${t.wandelingen} |`); }
  out.push('', '| omgeving | variant | gemist % | vals per 100 | voorstellen (bij n) | ≥ 1 afgekeurd terwijl gelopen % | gehaald / overg.-goedg. / overg.-open / afgekeurd / open |', '|---|---|---|---|---|---|---|');
  for (const g of [...new Set(rs.map((r) => r.gebied))]) {
    const Mg = meetlat(rs.filter((r) => r.gebied === g));
    for (const [n, m] of Object.entries(Mg)) { const t = m.tw;
      out.push(`| ${g} | ${n} | ${nl(m.s.gemist.p * 100)} | ${nl(m.s.vals.p * 100)} | ${m.vs ? `${m.vs.n} (${m.vs.fout})` : '–'} | ${nl(m.af.aandeel.p * 100)} | ${t.gehaald} / ${t.overgeslagenGoedgekeurd} / ${t.overgeslagenOpen} / ${t.afgekeurd} / ${t.open} |`); }
  }
  const rt = rekentijd(rs);
  out.push('', `Rekentijd achteraf (voorstellenVoorTeam, basis uit): gem. ${nl(rt.msPerWandeling, 2)} ms per wandeling (mediaan ${nl(rt.mediaan, 2)}, max ${nl(rt.max, 1)}), ${nl(rt.msPerUur, 2)} ms per patrouille-uur → geschat ${nl(rt.schatting150x4hS, 2)} s voor 150 patrouilles × 4 uur.`);
  out.push('', `Klassen per gebied (server): ${[...new Set(rs.map((r) => r.gebied))].map((g) => { const r = rs.find((x) => x.gebied === g); const c = { laag: 0, midden: 0, hoog: 0 }; for (const k of r.cpRisico) c[k]++; return `${g} ${c.laag}/${c.midden}/${c.hoog}`; }).join(', ')} (laag/midden/hoog); RISICO_EXTRA_M = ${RISICO_EXTRA_M}.`);
  return out.join('\n');
}

/**
 * Replay op een KOPIE van de productiedatabase (Stap 4): zelfde rekenstap als voorstelService (klokVenster, hits, overrides, alleen
 * aangezette patrouilles), zonder te schrijven. Geeft ALLEEN opgetelde aantallen terug (geen namen, plekken of tijden).
 */
export async function replay(dbFile, hikeIds) {
  const { openDb } = await import('../../server/db/index.js');
  const { createRepo } = await import('../../server/db/repo.js');
  const { klokVenster } = await import('../../server/services/nauwkeurigheidKaart.js');
  const repo = createRepo(openDb(dbFile));
  return hikeIds.map((id) => {
    const hike = repo.getHike(id); const cps = repo.listCheckpoints(id); const teams = repo.actieveTeams(id);
    const eind = hike.finishedAt ?? Date.now();
    let n = 0, k90 = 0, zonder = 0, fixes = 0; const teamMs = [];
    const t0 = performance.now();
    for (const t of teams) {
      const a = performance.now();
      const f = repo.listFixes({ hikeId: id, teamId: t.id });
      const venster = klokVenster(repo.listClockEvents(t.id), f, eind);
      const r = voorstellenVoorTeam({ cps, fixes: f, hits: repo.listHits(t.id), overrides: repo.listOverrides(t.id), klokVan: venster.van, klokTot: venster.tot });
      teamMs.push(performance.now() - a);
      n += r.voorstellen.length; k90 += r.voorstellen.filter((v) => v.kans >= BULK_KANS).length; zonder += r.zonder.length; fixes += f.length;
    }
    return { hike: id, status: hike.status, patrouilles: teams.length, checkpoints: cps.length, fixes, voorstellen: n, kans90: k90, zonder,
      msHike: performance.now() - t0, msPerPatrouille: teamMs.length ? teamMs.reduce((a, b) => a + b, 0) / teamMs.length : null, msMaxPatrouille: Math.max(0, ...teamMs) };
  });
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function main() {
  if (arg('replay')) { console.log(JSON.stringify(await replay(arg('replay'), arg('hikes', '1,2').split(',').map(Number)), null, 1)); return; }
  if (arg('rapport')) { console.log(rapport(JSON.parse(readFileSync(arg('rapport'), 'utf8')))); return; }
  const n = Number(arg('seeds', 20)), seed0 = Number(arg('seed', 1));
  const seeds = Array.from({ length: n }, (_, i) => seed0 + i);
  const lijst = (k, d) => (arg(k) ? arg(k).split(',') : d);
  const deelset = { gebieden: lijst('gebieden', GEBIEDEN), klassen: lijst('klassen', KLASSEN_LIJST), paden: lijst('paden', PADEN_LIJST).map(Number) };
  const tmp = arg('tmp', tmpdir()), werkers = Math.min(4, Number(arg('werkers', 4)));
  let commit = null;
  try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server scripts/simulatie scripts/onderzoek', { cwd: ROOT }).toString().trim()) commit += ' + niet-gecommitte wijzigingen'; } catch { /* geen git */ }
  const t0 = performance.now();
  const res = await draaiVoorstellenBank({ seeds, deelset, werkers, tmp,
    voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/voorstellen-bank.js ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'voorstellen-bank.json'), JSON.stringify({ commit, cmd, seeds, werkers, sec, m1: M1, bulkKans: BULK_KANS, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.voorstellenbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await voorstellenJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
