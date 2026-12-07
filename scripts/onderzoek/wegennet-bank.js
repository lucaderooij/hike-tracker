#!/usr/bin/env node
// Ronde 5 Taak 10 (I13, I14, P14): wegennet (HMM, m2 = hmm+gang+offroad uit het ongewijzigde prototype) met beslismoment. Varianten,
// meetlat en beslisregels staan vooraf vast in docs/DECISIONS.md ("Ronde 5 Taak 10, Stap 1"; meetlat = "Ronde 5 Taak 7, Stap 1").
// Elke variant krijgt per wandeling exact dezelfde fixes; telling met adapterTelling (hmm-bank.js), servermodules voor live, risico
// (server/logic/risico.js) en voorstellen m1 (server/logic/voorstellen.js).
//   uit                    live, productiegedrag (referentie)
//   uit ∪ m2 live60        live ∪ HMM-hits met 60 s vertraging (ronde 4)
//   U+gat                  idem, HMM-hits met de gat-regel (hmm-gatregel.js)
//   U+gat+risico           risico (+10 m bij "hoog") ∪ HMM live60 met gat-regel
//   U+gat+m1               U+gat ∪ alle voorstellen m1 (berekend t.o.v. de hits van U+gat)
//   U+gat+risico+m1        alle drie samen
//   c+ m1                  uit ∪ alle voorstellen m1 (controle met Taak 7)
//   c+ m2                  uit ∪ alle toevoegingen van m2 achteraf als voorstel (zoals ronde 4)
//   c+ (m1 ∪ m2)           uit ∪ voorstellen m1 ∪ toevoegingen m2 achteraf
// Voorstel-hits krijgen bron 'voorstel' (statusesFrom, Taak 8: in routevolgorde); live- en wegennet-hits blijven op tijd.
// Bronnen: 'bank' (de 7 gebieden), 'gpx-a' en 'gpx-b' (zie hmm-gpx-proef.js). psets: gevoeligheid (zie hmm-gevoeligheid.js).
//   node scripts/onderzoek/wegennet-bank.js [--bron bank|gpx-a|gpx-b] [--omg <gpx-omgevingen.json>] [--seeds 20] [--werkers 4]
//     [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3] [--psets '{"SIGMA_M+25":{"SIGMA_M":12.5}}'] [--alleen-gevoeligheid]
//   node scripts/onderzoek/wegennet-bank.js --rapport uit.json [--ref-cm1 <andere json>]
import { writeFileSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, samenvat, telt, ratioCI, cluster } from '../simulatie/run.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { ROOT } from '../simulatie/omgevingen.js';
import { adapterTelling, graafVoor } from './hmm-bank.js';
import { beslis, strepen, HMM, HMM_VARIANTEN } from './hmm-afstrepen.js';
import { gatRegel, strepenGat } from './hmm-gatregel.js';
import { voorstellenVoorTeam, BULK_KANS } from '../../server/logic/voorstellen.js';
import { statusesFrom } from '../../server/logic/progress.js';
import { klassenVoor } from './voorstellen-bank.js';
import { eindstatussen, uitkomstGelopen, telWandelingen } from './overslaan.js';

export const LIVE = ['uit', 'uit ∪ m2 live60', 'U+gat', 'U+gat+risico', 'U+gat+m1', 'U+gat+risico+m1'];
export const VOORSTEL = ['c+ m1', 'c+ m2', 'c+ (m1 ∪ m2)'];
export const NAMEN = [...LIVE, ...VOORSTEL];
const M2 = HMM_VARIANTEN['hmm+gang+offroad'];

let refMods = null;
/** Zelfde wrapper als voorstellen-bank.js: replaceCheckpoints schrijft `risico` niet, de app zet hem later met updateCheckpoint. */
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

/** Vereniging van hitlijsten [{ seq, at, bron? }]: per seq de vroegste; de bron van de eerste lijst wint bij gelijke tijd. */
export function unie(...lijsten) {
  const per = new Map();
  for (const l of lijsten) for (const h of l) { const o = per.get(h.seq); if (!o || h.at < o.at) per.set(h.seq, h); }
  return [...per.values()].sort((a, b) => a.at - b.at || a.seq - b.seq);
}
/** Eindstatussen zoals de app (statusesFrom: voorstel-hits in routevolgorde) en zoals Taak 7 (alles op tijd). */
export function statussen(aantal, hits) {
  const app = statusesFrom({ count: aantal, hits: hits.map((h, id) => ({ id, checkpointSeq: h.seq, at: h.at, bron: h.bron ?? null })), overrides: [] });
  return { app, tijd: eindstatussen(aantal, hits) };
}

async function bronD(job) {
  if (job.bron === 'bank' || !job.bron) return gebiedD(job.gebied);
  const { gebiedGpx } = await import('./hmm-gpx-proef.js');
  return gebiedGpx(job.bron, job.gebied, job.omg);
}

export async function wegennetJob(job) {
  const { padNr, seed, klassen, psets = {}, alleenGevoeligheid = false, tmp = tmpdir() } = job;
  const D = await bronD(job);
  const run = maakRun(D, padNr, seed);
  const Mo = await mods(tmp);
  const meetSettings = { ...Mo.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const kl = klassenVoor(D);
  const cpsUit = D.cps.map((c) => ({ ...c, risico: null }));
  const cpsRisico = D.cps.map((c) => ({ ...c, risico: kl.get(c.seq) }));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const wsVan = new Map(D.cps.map((c, i) => [c.seq, ws[i]]));
  const G = graafVoor(D).G;
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const sim = (cps, risicoStraal) => draaiHike(Mo, { route: D.route, routeLengthM: D.routeLengthM, cps, settings: { gpsAdaptief: false, risicoStraal }, teams: [{ fixes }] })[0];
    const lUit = sim(cpsUit, false);
    const rRef = lUit;
    const v = {}; const extra = {};
    const tel = (hits, ms) => adapterTelling(D, run, rRef, hits, meetSettings, { ms });
    // HMM: één pass (beslis) levert live60 en achteraf
    const hmm = (P) => {
      if (!G) return null;
      const t0 = performance.now();
      const b = beslis(G, fixes, { ...M2, P, vertragingen: [60] });
      const live60 = strepen(G, b.stappen, b.live60, D.cps, { gang: M2.gang, P });
      const tLive = performance.now() - t0;
      const live60gat = strepenGat(G, gatRegel(b.stappen, P), b.live60, D.cps, { gang: M2.gang, P });
      const t1 = performance.now();
      const achteraf = strepen(G, b.stappen, b.achteraf, D.cps, { gang: M2.gang, P });
      const tAch = tLive + (performance.now() - t1);
      return { live60, live60gat, achteraf, msLive: tLive, msAchteraf: tAch, stappen: b.stappen.length };
    };
    if (!alleenGevoeligheid) {
      const lRisico = sim(cpsRisico, true);
      const h = hmm(HMM);
      const zonder = !h; // zonder wegennet: terugval op live (in de bank nooit gebeurd in ronde 4)
      const hl = h ? h.live60 : [], hg = h ? h.live60gat : [], ha = h ? h.achteraf : [];
      const msLive = (h?.msLive ?? 0);
      const live = {
        uit: lUit.hits,
        'uit ∪ m2 live60': unie(lUit.hits, hl),
        'U+gat': unie(lUit.hits, hg),
        'U+gat+risico': unie(lRisico.hits, hg),
      };
      for (const [n, hits] of Object.entries(live)) v[n] = tel(hits, n === 'uit' ? lUit.ms : (n === 'U+gat+risico' ? lRisico.ms : lUit.ms) + msLive);
      // voorstellen m1 t.o.v. een basis
      const m1 = (basis) => { const t0 = performance.now();
        const { voorstellen } = voorstellenVoorTeam({ cps: D.cps, fixes, hits: basis.map((x) => ({ checkpointSeq: x.seq })) });
        return { vs: voorstellen.map((p) => ({ seq: p.seq, at: p.at, kans: p.kans, bron: 'voorstel' })), ms: performance.now() - t0 }; };
      const vsTel = (gekozen, msAchteraf) => { const t = (w) => gekozen.filter((p) => wsVan.get(p.seq) === w).length;
        return { n: gekozen.length, fout: t('n'), g: t('g'), w: t('w'), o: t('o'), k90: gekozen.filter((p) => p.kans >= BULK_KANS).length, msAchteraf }; };
      const combi = (naam, basis, vs, ms, msAchteraf) => {
        const bs = new Set(basis.map((x) => x.seq)); const nieuw = vs.filter((p) => !bs.has(p.seq));
        const hits = unie(basis, nieuw); v[naam] = tel(hits, ms); v[naam].vs = vsTel(nieuw, msAchteraf); extra[naam] = hits;
      };
      const a1 = m1(live['U+gat']); combi('U+gat+m1', live['U+gat'], a1.vs, lUit.ms + msLive, a1.ms);
      const a2 = m1(live['U+gat+risico']); combi('U+gat+risico+m1', live['U+gat+risico'], a2.vs, lRisico.ms + msLive, a2.ms);
      const a0 = m1(lUit.hits); combi('c+ m1', lUit.hits, a0.vs, lUit.ms, a0.ms);
      const m2vs = ha.map((x) => ({ seq: x.seq, at: x.at, kans: null, bron: 'voorstel' }));
      combi('c+ m2', lUit.hits, m2vs, lUit.ms, h?.msAchteraf ?? 0);
      const m1s = new Set(a0.vs.map((p) => p.seq));
      combi('c+ (m1 ∪ m2)', lUit.hits, [...a0.vs, ...m2vs.filter((p) => !m1s.has(p.seq))], lUit.ms, a0.ms + (h?.msAchteraf ?? 0));
      for (const n of LIVE) extra[n] ??= live[n];
      for (const [n, x] of Object.entries(v)) {
        const st = statussen(D.cps.length, extra[n]);
        x.uitkomst = uitkomstGelopen(st.app, ws); x.uitkomstTijd = uitkomstGelopen(st.tijd, ws);
        x.zonderWegennet = zonder;
      }
      v._hmm = { msLive: h?.msLive ?? null, msAchteraf: h?.msAchteraf ?? null, msM1: a0.ms, stappen: h?.stappen ?? 0 };
    } else {
      v.uit = tel(lUit.hits, lUit.ms);
    }
    for (const [pn, PX] of Object.entries(psets)) {
      const h = hmm({ ...HMM, ...PX });
      v[`U+gat [${pn}]`] = tel(unie(lUit.hits, h ? h.live60gat : []), lUit.ms + (h?.msLive ?? 0));
    }
    const refHits = v.uit.hits;
    for (const [n, x] of Object.entries(v)) if (n !== '_hmm') { const hs = new Set(x.hits); x.alleenRef = refHits.filter((s) => !hs.has(s)).length; }
    uit.push({ bron: job.bron ?? 'bank', gebied: job.gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq),
      cpSoort: D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon)), cpRisico: cpsRisico.map((c) => c.risico), ws, nFix: fixes.length,
      duurS: (fixes.at(-1).ts - fixes[0].ts) / 1000, v });
  }
  return uit;
}

export async function draaiWegennetBank({ bron = 'bank', gebieden, omg = null, seeds = 20, klassen = KLASSEN_LIJST, paden = PADEN_LIJST, werkers = 4, tmp = tmpdir(), psets = {}, alleenGevoeligheid = false, voortgang } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ bron, gebied, omg, padNr, seed, klassen, tmp, psets, alleenGevoeligheid });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await wegennetJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { wegennetbank: true } }));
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

// ---------- meetlat ----------
const nl = (x, d = 2) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pc = (c, d = 2) => (c.p == null ? '–' : `${nl(c.p * 100, d)} (${nl(c.lo * 100, d)}–${nl(c.hi * 100, d)})`);
const pd = (c) => `${c.p * 100 >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`;

function afgekeurd(rs, naam, veld) {
  const per = new Map();
  for (const r of rs) {
    const c = per.get(cluster(r)) ?? { x: 0, n: 0, d: 0 };
    const a = r.v[naam][veld].afgekeurdGelopen ? 1 : 0, b = r.v.uit[veld].afgekeurdGelopen ? 1 : 0;
    c.x += a; c.n++; c.d += a - b; per.set(cluster(r), c);
  }
  const cs = [...per.values()];
  return { aandeel: ratioCI(cs.map((c) => c.x), cs.map((c) => c.n)), verschil: ratioCI(cs.map((c) => c.d), cs.map((c) => c.n), false) };
}
const LIVE_MS = 5, ACHTERAF_S = 60;
/** Alle zes criteria per variant. rs: resultaten (telt). */
export function meetlat(rs, namen = NAMEN) {
  const it = rs.map((r) => ({ r, soort: null }));
  const ref = samenvat(it, 'uit');
  const perKlasse = (naam, k) => samenvat(rs.filter((r) => r.klasse === k).map((r) => ({ r, soort: null })), naam);
  const nN = rs.reduce((a, r) => a + [...r.ws].filter((w) => w === 'n').length, 0);
  const sec = rs.reduce((a, r) => a + r.duurS, 0);
  return Object.fromEntries(namen.filter((n) => rs[0]?.v[n]).map((naam) => {
    const s = samenvat(it, naam);
    const rel = ref.gemist.p ? (s.gemist.p - ref.gemist.p) / ref.gemist.p : null;
    const eerlijk = ['T1', 'T2'].map((k) => { const a = perKlasse(naam, k), b = perKlasse('uit', k);
      return { klasse: k, dG: (a.gemist.p - b.gemist.p) * 100, dV: (a.vals.p - b.vals.p) * 100 }; });
    const vs = rs.map((r) => r.v[naam].vs).filter(Boolean);
    const som = (k) => vs.reduce((a, x) => a + x[k], 0);
    const af = rs[0].v[naam].uitkomst ? afgekeurd(rs, naam, 'uitkomst') : null;
    const afT = rs[0].v[naam].uitkomstTijd ? afgekeurd(rs, naam, 'uitkomstTijd') : null;
    const achterafMs = vs.length ? som('msAchteraf') : 0;
    const schatting = vs.length ? (achterafMs / sec) * 3600 * 4 * 150 / 1000 : null;
    const c = {
      1: naam === 'uit' ? null : rel <= -0.25,
      2: naam === 'uit' ? null : s.dVals.lo <= 0,
      3: naam === 'uit' ? null : eerlijk.every((e) => e.dG <= 0.5 && e.dV <= 0.5),
      4: s.msFix <= LIVE_MS && (schatting == null || schatting <= ACHTERAF_S),
      5: vs.length ? som('fout') === 0 : true,
      6: naam === 'uit' || !af ? null : af.verschil.lo <= 0,
    };
    return [naam, { s, rel, eerlijk, af, afT, c, schatting, vs: vs.length ? { n: som('n'), fout: som('fout'), g: som('g'), w: som('w'), o: som('o'), regelVanDrie: nN ? 3 / nN : null, nN } : null,
      tw: rs[0].v[naam].uitkomst ? telWandelingen(rs.map((r) => r.v[naam].uitkomst)) : null }];
  }));
}

export function rapport(json, namen = NAMEN) {
  const rs = json.resultaten.filter(telt);
  const M = meetlat(rs, namen);
  const ok = (b) => (b == null ? '–' : b ? '✔' : '✘');
  const out = [`Bron: commit ${json.commit}, \`${json.cmd}\`, ${rs.length} wandelingen (telt) van ${json.resultaten.length}, ${json.sec} s.`, ''];
  out.push('| variant | gemist % (95 %-int.) | Δ gemist rel. | vals per 100 (95 %-int.) | Δ vals (pp, 95 %-int.) | T1 Δ gemist / vals (pp) | T2 Δ gemist / vals (pp) | ms per fix (med.) | achteraf s (150 × 4 h) | voorstellen (n / g / w / o) | afgekeurd terwijl gelopen % app (95 %-int.) | Δ app (pp) | idem op tijd % | crit. 1–6 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [n, m] of Object.entries(M)) {
    const e = m.eerlijk.map((x) => `${nl(x.dG)} / ${nl(x.dV)}`);
    out.push(`| ${n} | ${pc(m.s.gemist)} | ${n === 'uit' ? '–' : `${nl(m.rel * 100, 1)} %`} | ${pc(m.s.vals)} | ${n === 'uit' ? '–' : pd(m.s.dVals)} | ${e[0]} | ${e[1]} | ${nl(m.s.msFix, 3)} | ${m.schatting == null ? '–' : nl(m.schatting, 1)} | ${m.vs ? `${m.vs.n} (${m.vs.fout} / ${m.vs.g} / ${m.vs.w} / ${m.vs.o})` : '–'} | ${m.af ? pc(m.af.aandeel) : '–'} | ${n === 'uit' || !m.af ? '–' : pd(m.af.verschil)} | ${m.afT ? pc(m.afT.aandeel) : '–'} | ${[1, 2, 3, 4, 5, 6].map((k) => ok(m.c[k])).join(' ')} |`);
  }
  const nN = Object.values(M).find((m) => m.vs)?.vs;
  if (nN) out.push('', `Checkpoint-wandelingen met grondwaarheid n: ${nN.nN}; regel van drie bij 0 fout: ≤ ${nl(nN.regelVanDrie * 100, 4)} %.`);
  const hm = rs.map((r) => r.v._hmm).filter((x) => x?.msLive != null);
  if (hm.length) {
    const nf = rs.filter((r) => r.v._hmm?.msLive != null).reduce((a, r) => a + r.nFix, 0), sec = rs.reduce((a, r) => a + r.duurS, 0);
    const som = (k) => hm.reduce((a, x) => a + x[k], 0);
    out.push('', `Rekentijd HMM: live (beslis + strepen) ${nl(som('msLive') / nf, 3)} ms per fix; achteraf m2 ${nl(som('msAchteraf') / hm.length, 1)} ms per wandeling → ${nl(som('msAchteraf') / sec * 3600 * 600 / 1000, 1)} s voor 150 × 4 h; m1 ${nl(som('msM1') / sec * 3600 * 600 / 1000, 2)} s voor 150 × 4 h. Wandelingen zonder wegennet: ${rs.filter((r) => r.v.uit.zonderWegennet).length}.`);
  }
  out.push('', '| gebied | variant | wandelingen | gemist % | vals per 100 | afgekeurd terwijl gelopen % (app) | voorstellen (n) |', '|---|---|---|---|---|---|---|');
  for (const g of [...new Set(rs.map((r) => r.gebied))]) {
    const Mg = meetlat(rs.filter((r) => r.gebied === g), namen);
    for (const [n, m] of Object.entries(Mg)) out.push(`| ${g} | ${n} | ${m.s.runs} | ${nl(m.s.gemist.p * 100)} | ${nl(m.s.vals.p * 100)} | ${m.af ? nl(m.af.aandeel.p * 100) : '–'} | ${m.vs ? `${m.vs.n} (${m.vs.fout})` : '–'} |`);
  }
  return out.join('\n');
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
export function commitInfo() {
  try { let c = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server scripts/simulatie scripts/onderzoek', { cwd: ROOT }).toString().trim()) c += ' + niet-gecommitte wijzigingen'; return c; } catch { return null; }
}
export async function hoofd({ script, standaardGebieden, extra = {} }) {
  if (arg('rapport')) { const j = JSON.parse(readFileSync(arg('rapport'), 'utf8')); const nm = Object.keys(j.resultaten[0].v).filter((n) => n !== '_hmm');
    console.log(rapport(j, NAMEN.filter((n) => nm.includes(n)).concat(nm.filter((n) => !NAMEN.includes(n))))); return; }
  const n = Number(arg('seeds', 20)), seed0 = Number(arg('seed', 1));
  const seeds = Array.from({ length: n }, (_, i) => seed0 + i);
  const lijst = (k, d) => (arg(k) ? arg(k).split(',') : d);
  const bron = arg('bron', 'bank');
  const opts = { bron, omg: arg('omg') ? resolve(arg('omg')) : null, gebieden: lijst('gebieden', standaardGebieden(bron, arg('omg'))), klassen: lijst('klassen', KLASSEN_LIJST),
    paden: lijst('paden', PADEN_LIJST).map(Number), seeds, werkers: Math.min(4, Number(arg('werkers', 4))), tmp: arg('tmp', tmpdir()),
    psets: JSON.parse(arg('psets', '{}')), alleenGevoeligheid: process.argv.includes('--alleen-gevoeligheid'), ...extra };
  const t0 = performance.now();
  const res = await draaiWegennetBank({ ...opts, voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/${script} ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'wegennet-bank.json'), JSON.stringify({ commit: commitInfo(), cmd, seeds, sec, hmm: HMM, ...opts, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.wegennetbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await wegennetJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  hoofd({ script: 'wegennet-bank.js', standaardGebieden: () => GEBIEDEN }).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
