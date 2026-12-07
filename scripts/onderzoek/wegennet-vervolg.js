#!/usr/bin/env node
// Ronde 6 Taak 12 (J14): wegennet vervolg — varianten W1/W2/W3, vooraf vastgelegd in docs/DECISIONS.md ("Ronde 6 Taak 10"); de route
// op het wegennet komt uit scripts/onderzoek/route-op-wegennet.js (bevroren parameters, "Ronde 6 Taak 11"). Zelfde opzet als
// wegennet-bank.js (ronde 5): elke variant krijgt per wandeling exact dezelfde fixes; telling met adapterTelling (hmm-bank.js);
// live via de servermodules (draaiHike), m2 = hmm+gang+offroad uit het ongewijzigde prototype, m1 = server/logic/voorstellen.js.
//   uit                 live, productiegedrag (referentie), route zoals de app hem krijgt
//   uit ∪ m2 live60     controle (ronde 4/5)
//   W1                  uit ∪ m2-live60-hits die live niet had, met bron 'voorstel' (statusesFrom: routevolgorde), allemaal akkoord
//   W2                  W1 op de route op het wegennet (legOpWegennet → findJunctions, gang van m2, routeafstand; live ook)
//   W3                  uit ∪ voorstellen m1 ∪ m2-achteraf-toevoegingen waarvoor m1 ook een voorstel doet of de m1-kans ≥ 0,90
//   W1+risico, W2+risico, W3+risico   idem met live risicostraal (+10 m bij "hoog")
//   uit-weg, c+ m1      ter informatie
// W2 en uit-weg: checkpoints, routeafstand en grondwaarheid (waarheid() op het ware looppad) bij de route op het wegennet;
// de wandelaars lopen langs hetzelfde ware pad met dezelfde fixes.
//   node scripts/onderzoek/wegennet-vervolg.js [--bron bank|gpx-a|gpx-b] [--omg <gpx-omg.json>] [--seeds 20] [--werkers 4]
//     [--json uit.json] [--gebieden a,b] [--klassen T1] [--paden 1,3] [--gevoeligheid]
//   node scripts/onderzoek/wegennet-vervolg.js --rapport a.json[,b.json,…]
import { writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { draaiHike, waarheid, pct } from '../vergelijk-adaptief.js';
import { gebiedD, maakRun, GEBIEDEN, KLASSEN_LIJST, PADEN_LIJST, telt, ratioCI, cluster } from '../simulatie/run.js';
import { OMGEVINGEN } from '../simulatie/omgevingen.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from '../simulatie/varianten.js';
import { adapterTelling, graafVoor } from './hmm-bank.js';
import { beslis, strepen, HMM, HMM_VARIANTEN } from './hmm-afstrepen.js';
import { unie, statussen, commitInfo } from './wegennet-bank.js';
import { klassenVoor } from './voorstellen-bank.js';
import { uitkomstGelopen, telWandelingen } from './overslaan.js';
import { psets as gevoeligheidPsets } from './hmm-gevoeligheid.js';
import { GPX_ROUTES } from './hmm-gpx-proef.js';
import { legOpWegennet } from './route-op-wegennet.js';
import { voorstellenVoorTeam, bruikbaar, BULK_KANS, STANDAARD_DREMPEL, M1 } from '../../server/logic/voorstellen.js';
import { findJunctions } from '../../server/geo/junctions.js';
import { routeIndex } from '../../server/geo/route.js';
import { routeBbox, clipToBbox } from '../../server/geo/osm.js';
import { buildWalkGraph } from '../../server/services/walkGraph.js';

export const DREMPEL_W3 = STANDAARD_DREMPEL / 100;
export const NAMEN = ['uit', 'uit ∪ m2 live60', 'W1', 'W2', 'W3', 'W1+risico', 'W2+risico', 'W3+risico', 'uit-weg', 'c+ m1'];
/** Varianten die van de HMM-parameters afhangen (krijgen per gevoeligheidsset een achtervoegsel " [set]"). */
export const HMM_NAMEN = ['uit ∪ m2 live60', 'W1', 'W2', 'W3', 'W1+risico', 'W2+risico', 'W3+risico'];
/** Varianten op de route op het wegennet (eigen checkpoints en grondwaarheid). */
const WEG = new Set(['W2', 'W2+risico', 'uit-weg']);
const isWeg = (naam) => WEG.has(naam.replace(/ \[.*\]$/, ''));
const M2 = HMM_VARIANTEN['hmm+gang+offroad'];

// ---------- pure logica (test/wegennet-vervolg.test.js) ----------
/** W1/W2: hits van m2 die niet in de basis zitten, als voorstel (kans onbekend). */
export function nieuweVoorstellen(basis, m2) {
  const bs = new Set(basis.map((h) => h.seq));
  return m2.filter((h) => !bs.has(h.seq)).map((h) => ({ seq: h.seq, at: h.at, kans: null, bron: 'voorstel' }));
}
/** W3: voorstellen m1 ∪ m2-voorstellen waarvoor m1 ook een voorstel doet (dan telt dat van m1) of de m1-kans ≥ drempel is. */
export function w3Voorstellen(m1vs, m2vs, kansen, drempel = DREMPEL_W3) {
  const m1s = new Set(m1vs.map((p) => p.seq));
  return [...m1vs, ...m2vs.filter((p) => !m1s.has(p.seq) && (kansen.get(p.seq) ?? -1) >= drempel)];
}
/** Telling van voorstellen; criterium 5: elk voorstel bij grondwaarheid n is fout. */
export function vsTel(gekozen, wsVan, msAchteraf) {
  const t = (w) => gekozen.filter((p) => wsVan.get(p.seq) === w).length;
  return { n: gekozen.length, fout: t('n'), g: t('g'), w: t('w'), o: t('o'), k90: gekozen.filter((p) => p.kans >= BULK_KANS).length, msAchteraf };
}

// Filterstap van m1, GEKOPIEERD uit server/logic/voorstellen.js (Phi, erf, puntTotStuk, rts1, smooth, vlak; niet geëxporteerd) zodat
// die module ongewijzigd blijft. test/wegennet-vervolg.test.js bewaakt dat de kans gelijk is aan die van m1Passages.
const MM = 111_195;
const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x) {
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function puntTotStuk(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return { d: Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by), t };
}
function rts1(zs, ts, rs, q) {
  const n = zs.length, xf = [], Pf = [], xp = [], Pp = [];
  let x = [zs[0], 0], P = [rs[0], 0, 0, 4];
  for (let k = 0; k < n; k++) {
    if (k > 0) {
      const dt = (ts[k] - ts[k - 1]) / 1000;
      x = [x[0] + dt * x[1], x[1]];
      const [a, b, , d] = P;
      P = [a + 2 * dt * b + dt * dt * d + (q * dt ** 3) / 3, b + dt * d + (q * dt * dt) / 2, 0, d + q * dt];
      P[2] = P[1];
    }
    xp.push(x); Pp.push(P);
    const S = P[0] + rs[k], K0 = P[0] / S, K1 = P[2] / S, y = zs[k] - x[0];
    x = [x[0] + K0 * y, x[1] + K1 * y];
    P = [(1 - K0) * P[0], (1 - K0) * P[1], P[2] - K1 * P[0], P[3] - K1 * P[1]];
    xf.push(x); Pf.push(P);
  }
  const xs = new Array(n), Ps = new Array(n);
  xs[n - 1] = xf[n - 1]; Ps[n - 1] = Pf[n - 1];
  for (let k = n - 2; k >= 0; k--) {
    const dt = (ts[k + 1] - ts[k]) / 1000, F = Pf[k];
    const PF = [F[0] + dt * F[1], F[1], F[2] + dt * F[3], F[3]];
    const Q = Pp[k + 1], det = Q[0] * Q[3] - Q[1] * Q[2];
    const inv = [Q[3] / det, -Q[1] / det, -Q[2] / det, Q[0] / det];
    const C = [PF[0] * inv[0] + PF[1] * inv[2], PF[0] * inv[1] + PF[1] * inv[3], PF[2] * inv[0] + PF[3] * inv[2], PF[2] * inv[1] + PF[3] * inv[3]];
    const dx = [xs[k + 1][0] - xp[k + 1][0], xs[k + 1][1] - xp[k + 1][1]];
    xs[k] = [xf[k][0] + C[0] * dx[0] + C[1] * dx[1], xf[k][1] + C[2] * dx[0] + C[3] * dx[1]];
    const dP = [Ps[k + 1][0] - Q[0], Ps[k + 1][1] - Q[1], Ps[k + 1][2] - Q[2], Ps[k + 1][3] - Q[3]];
    const CdP = [C[0] * dP[0] + C[1] * dP[2], C[0] * dP[1] + C[1] * dP[3], C[2] * dP[0] + C[3] * dP[2], C[2] * dP[1] + C[3] * dP[3]];
    const o = F[1] + CdP[0] * C[2] + CdP[1] * C[3];
    Ps[k] = [F[0] + CdP[0] * C[0] + CdP[1] * C[1], o, o, F[3] + CdP[2] * C[2] + CdP[3] * C[3]];
  }
  return { x: xs.map((v) => v[0]), v: Ps.map((p) => Math.max(p[0], 0)) };
}
function smooth(pts, P) {
  const stukken = []; let cur = [];
  for (const p of pts) { if (cur.length && p.ts - cur.at(-1).ts > P.GAP_S * 1000) { stukken.push(cur); cur = []; } cur.push(p); }
  if (cur.length) stukken.push(cur);
  return stukken.map((s) => {
    const ts = s.map((p) => p.ts), rs = s.map((p) => (P.ACC_SIGMA * Math.max(P.MIN_ACC_M, p.acc)) ** 2);
    const X = rts1(s.map((p) => p.x), ts, rs, P.Q), Y = rts1(s.map((p) => p.y), ts, rs, P.Q);
    return s.map((p, k) => ({ x: X.x[k], y: Y.x[k], ts: p.ts, sig: Math.sqrt((X.v[k] + Y.v[k]) / 2) }));
  });
}
function vlak(cps, fixes) {
  const lat0 = cps[0]?.lat ?? fixes[0]?.lat ?? 52, k = Math.cos((lat0 * Math.PI) / 180);
  return (lat, lon) => ({ x: lon * k * MM, y: lat * MM });
}
/**
 * m1-kans per checkpoint: Phi((R_M − d)/σ) op het punt van het Kalman-spoor (lijnstukken, zoals m1) dat het dichtst bij het checkpoint
 * komt, over het hele spoor, zonder volgorde-eis. → Map seq → kans (leeg zonder bruikbare fixes).
 */
export function m1Kansen({ cps, fixes, P = M1 }) {
  const xy = vlak(cps, fixes);
  const pts = bruikbaar(fixes, P).map((f) => ({ ...xy(f.lat, f.lon), ts: f.ts, acc: Math.max(P.MIN_ACC_M, f.accuracy) }));
  const uit = new Map();
  if (!pts.length) return uit;
  const sts = smooth(pts, P);
  for (const c of cps) {
    const q = xy(c.lat, c.lon);
    let best = null;
    for (const st of sts) for (let k = 0; k < st.length; k++) {
      const a = st[Math.max(0, k - 1)], b = st[k];
      const { d, t } = puntTotStuk(q, a, b);
      if (!best || d < best.d) best = { d, sig: a.sig + t * (b.sig - a.sig) };
    }
    uit.set(c.seq, Phi((P.R_M - best.d) / Math.max(best.sig, 0.5)));
  }
  return uit;
}

// ---------- gebieden ----------
let refMods = null;
/** Gekopieerd uit wegennet-bank.js (niet geëxporteerd): replaceCheckpoints schrijft `risico` niet; de app zet hem met updateCheckpoint. */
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
async function bronD(job) {
  if (job.bron === 'bank' || !job.bron) return gebiedD(job.gebied);
  const { gebiedGpx } = await import('./hmm-gpx-proef.js');
  return gebiedGpx(job.bron, job.gebied, job.omg);
}
/** Checkpoints zoals de app (gekopieerd uit hmm-gpx-proef.js: findJunctions op de wegen binnen route + 100 m, DEFAULT_SETTINGS). */
const JUNCTIE = { matchToleranceM: 12, mergeM: 5 };
const checkpointsApp = (route, wegen) => findJunctions(route, clipToBbox(wegen, routeBbox(route, 100)), JUNCTIE);
const wegCache = new Map();
/** Hetzelfde gebied met de app-route op het wegennet gelegd (legOpWegennet); ware pad (D.R), kaart en ruis blijven gelijk. */
export function wegD(D) {
  if (wegCache.has(D.o.naam)) return wegCache.get(D.o.naam);
  const route0 = D.route.map(([lat, lon]) => ({ lat, lon }));
  const graph = buildWalkGraph(clipToBbox(D.o.wegen, routeBbox(route0, 100)));
  const w = legOpWegennet(route0, graph);
  const cps = checkpointsApp(w.route, D.o.wegen);
  const routeLengthM = routeIndex(w.route).cum.at(-1);
  // D2.R blijft het ware looppad (zoals gpx-b in hmm-gpx-proef.js): meet() gebruikt R alleen voor finish-plek en "van de route"
  // (klok en meldingen); die tellen niet mee in de zes criteria. Checkpoints en grondwaarheid komen uit cpsXY van de route op het wegennet.
  const D2 = { ...D, o: { ...D.o, naam: `${D.o.naam}:weg`, route: w.route, routeLengthM, checkpoints: cps }, route: w.route.map((p) => [p.lat, p.lon]),
    routeLengthM, cps, cpsXY: cps.map((c) => ({ ...D.P.xy(c), seq: c.seq, routeDistanceM: c.routeDistanceM })),
    weg: { afwijkingM: w.afwijkingM, stukkenZonderWeg: w.stukkenZonderWeg } };
  wegCache.set(D.o.naam, D2);
  return D2;
}

// ---------- één job ----------
const wsVanRun = (wh, phoneOnS) => wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');

export async function vervolgJob(job) {
  const { padNr, seed, klassen, psets = { '': {} }, tmp = tmpdir() } = job;
  const D = await bronD(job);
  const D2 = wegD(D);
  const run = maakRun(D, padNr, seed);
  const run2 = { ...run, wh: waarheid(run.pad, D2.cpsXY) };
  const Mo = await mods(tmp);
  const meetSettings = { ...Mo.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  const kl = klassenVoor(D), kl2 = klassenVoor(D2);
  const cpsUit = D.cps.map((c) => ({ ...c, risico: null })), cpsRisico = D.cps.map((c) => ({ ...c, risico: kl.get(c.seq) }));
  const cpsUit2 = D2.cps.map((c) => ({ ...c, risico: null })), cpsRisico2 = D2.cps.map((c) => ({ ...c, risico: kl2.get(c.seq) }));
  const ws = wsVanRun(run.wh, run.phoneOnS), ws2 = wsVanRun(run2.wh, run.phoneOnS);
  const wsVan = new Map(D.cps.map((c, i) => [c.seq, ws[i]])), wsVan2 = new Map(D2.cps.map((c, i) => [c.seq, ws2[i]]));
  const G = graafVoor(D).G, G2 = graafVoor(D2).G;
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const sim = (Dx, cps, risicoStraal) => draaiHike(Mo, { route: Dx.route, routeLengthM: Dx.routeLengthM, cps, settings: { gpsAdaptief: false, risicoStraal }, teams: [{ fixes }] })[0];
    const lUit = sim(D, cpsUit, false), lRisico = sim(D, cpsRisico, true);
    const lUitW = sim(D2, cpsUit2, false), lRisicoW = sim(D2, cpsRisico2, true);
    const v = {}; const hitsVan = {};
    const zet = (naam, weg, hits, ms, vs = null) => {
      const x = weg ? adapterTelling(D2, run2, lUitW, hits, meetSettings, { ms }) : adapterTelling(D, run, lUit, hits, meetSettings, { ms });
      if (vs) x.vs = vs;
      if (weg) x.weg = true;
      const st = statussen(weg ? D2.cps.length : D.cps.length, hits);
      x.uitkomst = uitkomstGelopen(st.app, weg ? ws2 : ws); x.uitkomstTijd = uitkomstGelopen(st.tijd, weg ? ws2 : ws);
      v[naam] = x; hitsVan[naam] = hits;
    };
    const combi = (naam, weg, basis, nieuw, ms, msAchteraf) => zet(naam, weg, unie(basis, nieuw), ms, vsTel(nieuw, weg ? wsVan2 : wsVan, msAchteraf));
    zet('uit', false, lUit.hits, lUit.ms);
    zet('uit-weg', true, lUitW.hits, lUitW.ms);
    const m1 = (basis) => { const t0 = performance.now();
      const { voorstellen } = voorstellenVoorTeam({ cps: D.cps, fixes, hits: basis.map((x) => ({ checkpointSeq: x.seq })) });
      return { vs: voorstellen.map((p) => ({ seq: p.seq, at: p.at, kans: p.kans, bron: 'voorstel' })), ms: performance.now() - t0 }; };
    const a0 = m1(lUit.hits), aR = m1(lRisico.hits);
    const tk = performance.now(); const kansen = m1Kansen({ cps: D.cps, fixes }); const msKans = performance.now() - tk;
    combi('c+ m1', false, lUit.hits, a0.vs, lUit.ms, a0.ms);
    const hmmT = {};
    for (const [pn, PX] of Object.entries(psets)) {
      const P = { ...HMM, ...PX }; const sfx = pn ? ` [${pn}]` : '';
      if (!G || !G2) throw new Error(`geen wegennet voor ${D.o.naam}`);
      const t0 = performance.now();
      const b = beslis(G, fixes, { ...M2, P, vertragingen: [60] });
      const hl = strepen(G, b.stappen, b.live60, D.cps, { gang: M2.gang, P });
      const msLive = performance.now() - t0;
      const t1 = performance.now();
      const ha = strepen(G, b.stappen, b.achteraf, D.cps, { gang: M2.gang, P });
      const msAchteraf = msLive + (performance.now() - t1);
      const t2 = performance.now();
      const b2 = beslis(G2, fixes, { ...M2, P, vertragingen: [60] });
      const hl2 = strepen(G2, b2.stappen, b2.live60, D2.cps, { gang: M2.gang, P });
      const msLive2 = performance.now() - t2;
      zet(`uit ∪ m2 live60${sfx}`, false, unie(lUit.hits, hl), lUit.ms + msLive);
      combi(`W1${sfx}`, false, lUit.hits, nieuweVoorstellen(lUit.hits, hl), lUit.ms + msLive, 0);
      combi(`W1+risico${sfx}`, false, lRisico.hits, nieuweVoorstellen(lRisico.hits, hl), lRisico.ms + msLive, 0);
      combi(`W2${sfx}`, true, lUitW.hits, nieuweVoorstellen(lUitW.hits, hl2), lUitW.ms + msLive2, 0);
      combi(`W2+risico${sfx}`, true, lRisicoW.hits, nieuweVoorstellen(lRisicoW.hits, hl2), lRisicoW.ms + msLive2, 0);
      const m2vs = (basis) => nieuweVoorstellen(basis, ha);
      const w3 = (basis, a) => { const bs = new Set(basis.map((x) => x.seq)); return w3Voorstellen(a.vs, m2vs(basis), kansen).filter((p) => !bs.has(p.seq)); };
      combi(`W3${sfx}`, false, lUit.hits, w3(lUit.hits, a0), lUit.ms, a0.ms + msAchteraf + msKans);
      combi(`W3+risico${sfx}`, false, lRisico.hits, w3(lRisico.hits, aR), lRisico.ms, aR.ms + msAchteraf + msKans);
      hmmT[pn || 'basis'] = { msLive, msAchteraf, msLive2, stappen: b.stappen.length };
    }
    v._hmm = { ...hmmT.basis ?? Object.values(hmmT)[0], msM1: a0.ms, msKans, psets: hmmT };
    const refHits = v.uit.hits;
    for (const [n, x] of Object.entries(v)) if (n !== '_hmm' && !x.weg) { const hs = new Set(x.hits); x.alleenRef = refHits.filter((s) => !hs.has(s)).length; }
    for (const [n, x] of Object.entries(v)) if (n !== '_hmm' && x.weg) x.alleenRef = 0;
    uit.push({ bron: job.bron ?? 'bank', gebied: job.gebied, klasse, pad: padNr, seed, padSoort: run.info.soort,
      cpSeq: D.cps.map((c) => c.seq), cpSoort: D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon)), cpRisico: cpsRisico.map((c) => c.risico), ws,
      cpSeqWeg: D2.cps.map((c) => c.seq), wsWeg: ws2, nCp: D.cps.length, nCpWeg: D2.cps.length, wegInfo: D2.weg,
      nFix: fixes.length, duurS: (fixes.at(-1).ts - fixes[0].ts) / 1000, v });
  }
  return uit;
}

export async function draaiVervolg({ bron = 'bank', gebieden, omg = null, seeds = 20, klassen = KLASSEN_LIJST, paden = PADEN_LIJST, werkers = 4, tmp = tmpdir(), psets, voortgang } = {}) {
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ bron, gebied, omg, padNr, seed, klassen, tmp, psets });
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (let i = 0; i < jobs.length; i++) { res[i] = await vervolgJob(jobs[i]); voortgang?.(i + 1, jobs.length); } return res.flat(); }
  const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { wegennetvervolg: true } }));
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

// ---------- meetlat (zes criteria; gekopieerd uit wegennet-bank.js met telling per variant op de eigen checkpoints) ----------
/** Als telCps (run.js), maar W2/uit-weg tellen op de checkpoints en grondwaarheid van de route op het wegennet. */
function telCpsV(r, naam) {
  const x = r.v[naam]; const ws = x.weg ? r.wsWeg : r.ws, seq = x.weg ? r.cpSeqWeg : r.cpSeq;
  const hits = new Set(x.hits); const t = { TP: 0, FN: 0, FP: 0, TN: 0 };
  for (let i = 0; i < ws.length; i++) { const h = hits.has(seq[i]), w = ws[i]; if (w === 'g') h ? t.TP++ : t.FN++; else if (w === 'n') h ? t.FP++ : t.TN++; }
  return t;
}
/**
 * Gepaard verschil van twee percentages p_v − p_u per cluster (elk op de eigen noemer), cluster-robuust:
 * u_c = (X_v,c − p_v·N_v,c)/n̄_v − (X_u,c − p_u·N_u,c)/n̄_u, se = √(Σu²/(k(k−1))). Bij gelijke noemers gelijk aan ratioCI(X_v − X_u, N, false).
 */
export function verschilCI(xv, nv, xu, nu) {
  const k = xv.length, s = (a) => a.reduce((x, y) => x + y, 0);
  const Nv = s(nv), Nu = s(nu);
  if (!Nv || !Nu) return { p: null, lo: null, hi: null, X: s(xv) - s(xu), N: Nv };
  const pv = s(xv) / Nv, pu = s(xu) / Nu, bv = Nv / k, bu = Nu / k, p = pv - pu;
  let q = 0; for (let i = 0; i < k; i++) q += ((xv[i] - pv * nv[i]) / bv - (xu[i] - pu * nu[i]) / bu) ** 2;
  const se = k > 1 ? Math.sqrt(q / (k * (k - 1))) : 0;
  return { p, lo: p - 1.96 * se, hi: p + 1.96 * se, X: s(xv) - s(xu), N: Nv };
}
/** Als samenvat (run.js) zonder ruistype; gepaard verschil t.o.v. `uit`. */
export function samenvatV(rs, naam, refNaam = 'uit') {
  rs = rs.filter((r) => r.v[naam]);
  const per = new Map();
  for (const r of rs) {
    const k = cluster(r); const c = per.get(k) ?? { FN: 0, P: 0, FP: 0, Ni: 0, dFN: 0, dFP: 0, rFN: 0, rP: 0, rFP: 0, rNi: 0 };
    const t = telCpsV(r, naam), tr = telCpsV(r, refNaam);
    c.FN += t.FN; c.P += t.TP + t.FN; c.FP += t.FP; c.Ni += t.FP + t.TN; c.dFN += t.FN - tr.FN; c.dFP += t.FP - tr.FP;
    c.rFN += tr.FN; c.rP += tr.TP + tr.FN; c.rFP += tr.FP; c.rNi += tr.FP + tr.TN;
    per.set(k, c);
  }
  const cs = [...per.values()];
  const kol = (k) => cs.map((c) => c[k]);
  // Weg-varianten tellen op andere checkpoints dan uit: Δ = verschil van percentages, elk op de eigen noemer (fixronde 1).
  const weg = rs.some((r) => r.v[naam].weg) !== rs.some((r) => r.v[refNaam].weg);
  return { runs: rs.length, clusters: cs.length,
    gemist: ratioCI(kol('FN'), kol('P')), vals: ratioCI(kol('FP'), kol('Ni')),
    dGemist: weg ? verschilCI(kol('FN'), kol('P'), kol('rFN'), kol('rP')) : ratioCI(kol('dFN'), kol('P'), false),
    dVals: weg ? verschilCI(kol('FP'), kol('Ni'), kol('rFP'), kol('rNi')) : ratioCI(kol('dFP'), kol('Ni'), false),
    msFix: pct(rs.map((r) => r.v[naam].ms), 0.5) };
}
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
export function meetlat(rs, namen) {
  const ref = samenvatV(rs, 'uit');
  const nN = rs.reduce((a, r) => a + [...r.ws].filter((w) => w === 'n').length, 0);
  const sec = rs.reduce((a, r) => a + r.duurS, 0);
  return Object.fromEntries(namen.filter((n) => rs[0]?.v[n]).map((naam) => {
    const s = samenvatV(rs, naam);
    const rel = ref.gemist.p ? (s.gemist.p - ref.gemist.p) / ref.gemist.p : null;
    const eerlijk = ['T1', 'T2'].map((k) => { const sub = rs.filter((r) => r.klasse === k); const a = samenvatV(sub, naam), b = samenvatV(sub, 'uit');
      return { klasse: k, dG: (a.gemist.p - b.gemist.p) * 100, dV: (a.vals.p - b.vals.p) * 100 }; });
    const vs = rs.map((r) => r.v[naam].vs).filter(Boolean);
    const som = (k) => vs.reduce((a, x) => a + x[k], 0);
    const af = afgekeurd(rs, naam, 'uitkomst'), afT = afgekeurd(rs, naam, 'uitkomstTijd');
    const schatting = vs.length ? (som('msAchteraf') / sec) * 3600 * 4 * 150 / 1000 : null;
    const c = {
      1: naam === 'uit' ? null : rel <= -0.25,
      2: naam === 'uit' ? null : s.dVals.lo <= 0,
      3: naam === 'uit' ? null : eerlijk.every((e) => e.dG <= 0.5 && e.dV <= 0.5),
      4: s.msFix <= LIVE_MS && (schatting == null || schatting <= ACHTERAF_S),
      5: vs.length ? som('fout') === 0 : true,
      6: naam === 'uit' ? null : af.verschil.lo <= 0,
    };
    return [naam, { s, rel, eerlijk, af, afT, c, schatting, vs: vs.length ? (() => { const nNv = rs[0].v[naam].weg ? rs.reduce((a, r) => a + [...r.wsWeg].filter((w) => w === 'n').length, 0) : nN;
      return { n: som('n'), fout: som('fout'), g: som('g'), w: som('w'), o: som('o'), nN: nNv, regelVanDrie: nNv ? 3 / nNv : null }; })() : null,
      tw: telWandelingen(rs.map((r) => r.v[naam].uitkomst)) }];
  }));
}

// ---------- rapport ----------
const nl = (x, d = 2) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pc = (c, d = 2) => (c.p == null ? '–' : `${nl(c.p * 100, d)} (${nl(c.lo * 100, d)}–${nl(c.hi * 100, d)})`);
const pd = (c) => `${c.p * 100 >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`;
const ok = (b) => (b == null ? '–' : b ? '✔' : '✘');
const SET = { bank: 'A', 'gpx-a': 'B', 'gpx-b': 'C' };

/** Sets in één JSON: basis (zonder achtervoegsel; niet bij --gevoeligheid) en per gevoeligheidsset. */
export function setsVan(json) {
  const rs = json.resultaten.filter(telt);
  const namen = Object.keys(rs[0].v).filter((n) => n !== '_hmm');
  const sfx = [...new Set(namen.map((n) => n.match(/ \[(.*)\]$/)?.[1]).filter(Boolean))];
  const uit = [];
  if (!json.gevoeligheid) uit.push({ label: `${SET[json.bron] ?? json.bron} (${json.bron})`, set: SET[json.bron], bron: json.bron, pset: null, rs, namen: NAMEN.filter((n) => namen.includes(n)) });
  for (const p of sfx) uit.push({ label: `D ${json.bron} ${p}`, set: 'D', bron: json.bron, pset: p, rs,
    namen: ['uit', ...HMM_NAMEN.map((n) => `${n} [${p}]`).filter((n) => namen.includes(n))] });
  return uit;
}
const basisNaam = (n) => n.replace(/ \[.*\]$/, '');

function setTabel(json, S) {
  const M = meetlat(S.rs, S.namen);
  const out = [`### Set ${S.label}`, '', `Bron: commit ${json.commit}, \`${json.cmd}\`, ${S.rs.length} wandelingen (telt) van ${json.resultaten.length}, ${json.sec} s.`, '',
    '| variant | gemist % (95 %-int.) | Δ gemist rel. | vals per 100 (95 %-int.) | Δ vals (pp, 95 %-int.) | T1 Δ gemist / vals (pp) | T2 Δ gemist / vals (pp) | ms per fix (med.) | achteraf s (150 × 4 h) | voorstellen (n / fout / g / w / o) | afgekeurd terwijl gelopen % app (95 %-int.) | Δ app (pp) | idem op tijd % | crit. 1–6 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const [n, m] of Object.entries(M)) {
    const e = m.eerlijk.map((x) => `${nl(x.dG)} / ${nl(x.dV)}`);
    out.push(`| ${n} | ${pc(m.s.gemist)} | ${n === 'uit' ? '–' : `${nl(m.rel * 100, 1)} %`} | ${pc(m.s.vals)} | ${n === 'uit' ? '–' : pd(m.s.dVals)} | ${e[0]} | ${e[1]} | ${nl(m.s.msFix, 3)} | ${m.schatting == null ? '–' : nl(m.schatting, 1)} | ${m.vs ? `${m.vs.n} (${m.vs.fout} / ${m.vs.g} / ${m.vs.w} / ${m.vs.o})` : '–'} | ${pc(m.af.aandeel)} | ${n === 'uit' ? '–' : pd(m.af.verschil)} | ${pc(m.afT.aandeel)} | ${[1, 2, 3, 4, 5, 6].map((k) => ok(m.c[k])).join(' ')} |`);
  }
  const vsM = Object.values(M).find((m) => m.vs)?.vs;
  if (vsM) out.push('', `Checkpoint-wandelingen met grondwaarheid n (route zoals de app hem krijgt): ${vsM.nN}; regel van drie bij 0 fout: ≤ ${nl(vsM.regelVanDrie * 100, 4)} %.`);
  const vsW = Object.values(M).find((m) => m.vs && m.vs.nN !== vsM?.nN)?.vs;
  if (vsW) out.push('', `Idem op de route op het wegennet (W2): ${vsW.nN}; regel van drie: ≤ ${nl(vsW.regelVanDrie * 100, 4)} %.`);
  if (!S.pset) {
    const hm = S.rs.map((r) => r.v._hmm).filter(Boolean);
    const nf = S.rs.reduce((a, r) => a + r.nFix, 0), sec = S.rs.reduce((a, r) => a + r.duurS, 0), som = (k) => hm.reduce((a, x) => a + (x[k] ?? 0), 0);
    out.push('', `Rekentijd HMM: live (beslis + strepen) ${nl(som('msLive') / nf, 3)} ms per fix (op het wegennet ${nl(som('msLive2') / nf, 3)}); achteraf m2 ${nl(som('msAchteraf') / sec * 3600 * 600 / 1000, 1)} s voor 150 × 4 h; m1 ${nl(som('msM1') / sec * 3600 * 600 / 1000, 2)} s; m1-kans (W3) ${nl(som('msKans') / sec * 3600 * 600 / 1000, 2)} s.`);
    out.push('', '| gebied | checkpoints uit | checkpoints uit-weg | afwijking weg mediaan / p95 / max (m) | stukken zonder weg | gemist % uit | vals per 100 uit | gemist % uit-weg | vals per 100 uit-weg |', '|---|---|---|---|---|---|---|---|---|');
    for (const g of [...new Set(S.rs.map((r) => r.gebied))]) {
      const rg = S.rs.filter((r) => r.gebied === g); const r0 = rg[0]; const Mg = meetlat(rg, ['uit', 'uit-weg']); const a = r0.wegInfo.afwijkingM;
      out.push(`| ${g} | ${r0.nCp} | ${r0.nCpWeg} | ${nl(a.mediaan, 1)} / ${nl(a.p95, 1)} / ${nl(a.max, 1)} | ${r0.wegInfo.stukkenZonderWeg} | ${nl(Mg.uit.s.gemist.p * 100)} | ${nl(Mg.uit.s.vals.p * 100)} | ${nl(Mg['uit-weg'].s.gemist.p * 100)} | ${nl(Mg['uit-weg'].s.vals.p * 100)} |`);
    }
    out.push('', '| gebied | variant | wandelingen | gemist % | vals per 100 | afgekeurd terwijl gelopen % (app) | voorstellen (n / fout) |', '|---|---|---|---|---|---|---|');
    for (const g of [...new Set(S.rs.map((r) => r.gebied))]) {
      const Mg = meetlat(S.rs.filter((r) => r.gebied === g), S.namen);
      for (const [n, m] of Object.entries(Mg)) out.push(`| ${g} | ${n} | ${m.s.runs} | ${nl(m.s.gemist.p * 100)} | ${nl(m.s.vals.p * 100)} | ${nl(m.af.aandeel.p * 100)} | ${m.vs ? `${m.vs.n} / ${m.vs.fout}` : '–'} |`);
    }
  }
  return { tekst: out.join('\n'), M };
}

/** Beslisregels (I) en (II) uit "Ronde 6 Taak 10" over alle gegeven sets. */
export function beslisregels(sets) {
  const D25 = (S) => S.set === 'D' && / [−+]25$/.test(S.pset);
  const nodigI = (S) => ['A', 'B', 'C'].includes(S.set) || (D25(S) && ['bank', 'gpx-b'].includes(S.bron));
  const nodigII = (S) => ['A', 'B', 'C', 'D'].includes(S.set) && (S.set !== 'D' || ['bank', 'gpx-b'].includes(S.bron));
  const verwachtD = Object.keys(gevoeligheidPsets()).filter((p) => p !== 'basis');
  const ontbreekt = (fil) => { const m = [];
    for (const s of ['A', 'B', 'C']) if (!sets.some((S) => S.set === s)) m.push(s);
    for (const b of ['bank', 'gpx-b']) for (const p of verwachtD.filter(fil)) if (!sets.some((S) => S.set === 'D' && S.bron === b && S.pset === p)) m.push(`D ${b} ${p}`);
    return m; };
  const out = ['## Beslisregels', ''];
  const regelI = ['W1', 'W2', 'W1+risico', 'W2+risico'].map((v) => {
    const rij = sets.filter(nodigI).map((S) => { const naam = S.pset ? `${v} [${S.pset}]` : v; const m = S.M[naam];
      const goed = m ? [1, 2, 3, 4, 5, 6].every((k) => m.c[k] === true) : false;
      return { S, goed, mis: m ? [1, 2, 3, 4, 5, 6].filter((k) => m.c[k] !== true) : ['ontbreekt'] }; });
    return { v, goed: rij.length > 0 && rij.every((x) => x.goed), rij };
  });
  const misI = ontbreekt((p) => / [−+]25$/.test(p));
  out.push('### (I) bouwen als voorstel: W1 of W2 (± risico) haalt alle zes criteria op A, B, C en elke ± 25 %-set van D (bank en gpx-b)', '');
  out.push('| variant | ' + sets.filter(nodigI).map((S) => S.label).join(' | ') + ' | regel (I) |', '|---|' + sets.filter(nodigI).map(() => '---|').join('') + '---|');
  for (const r of regelI) out.push(`| ${r.v} | ${r.rij.map((x) => (x.goed ? '✔' : `✘ (${x.mis.join(',')})`)).join(' | ')} | ${misI.length ? 'onvolledig' : ok(r.goed)} |`);
  out.push('', `Regel (I): ${misI.length ? `**onvolledig** — ontbrekende sets: ${misI.join(', ')}` : regelI.some((r) => r.goed) ? '**✔ geslaagd**' : '**✘ niet geslaagd**'}.`, '');
  const regelII = ['W3', 'W3+risico'].map((v) => {
    const rij = sets.filter(nodigII).map((S) => { const naam = S.pset ? `${v} [${S.pset}]` : v; const m = S.M[naam];
      const fout = m?.vs ? m.vs.fout : null;
      const minder = S.set === 'D' ? null : (m && S.M['c+ m1'] ? m.s.gemist.p < S.M['c+ m1'].s.gemist.p : false);
      return { S, fout, minder, goed: fout === 0 && minder !== false }; });
    return { v, goed: rij.length > 0 && rij.every((x) => x.goed), rij };
  });
  const misII = ontbreekt(() => true);
  out.push('### (II) bouwen als steun voor m1: W3 (± risico) 0 foute voorstellen op A, B, C en alle sets van D (incl. ± 50 %), en minder gemist dan `c+ m1` op A, B en C', '');
  out.push('| variant | ' + sets.filter(nodigII).map((S) => S.label).join(' | ') + ' | regel (II) |', '|---|' + sets.filter(nodigII).map(() => '---|').join('') + '---|');
  for (const r of regelII) out.push(`| ${r.v} | ${r.rij.map((x) => `${x.goed ? '✔' : '✘'} fout ${x.fout ?? '–'}${x.minder == null ? '' : `, ${x.minder ? '<' : '≥'} c+ m1`}`).join(' | ')} | ${misII.length ? 'onvolledig' : ok(r.goed)} |`);
  out.push('', `Regel (II): ${misII.length ? `**onvolledig** — ontbrekende sets: ${misII.join(', ')}` : regelII.some((r) => r.goed) ? '**✔ geslaagd**' : '**✘ niet geslaagd**'}.`);
  out.push('', `Uitkomst: ${misI.length || misII.length ? 'nog niet te beoordelen (sets ontbreken)' : regelI.some((r) => r.goed) ? '(I) bouwen als voorstel' : regelII.some((r) => r.goed) ? '(II) bouwen als steun voor m1' : '(III) niet bouwen; wachten op echte proefloopdata'}.`);
  return out.join('\n');
}

export function rapport(jsons) {
  const sets = []; const delen = [];
  for (const j of jsons) for (const S of setsVan(j)) { const t = setTabel(j, S); S.M = t.M; sets.push(S); delen.push(t.tekst); }
  return [...delen, '', beslisregels(sets)].join('\n\n');
}

// ---------- hoofdprogramma ----------
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function hoofd() {
  if (arg('rapport')) { console.log(rapport(arg('rapport').split(',').map((f) => JSON.parse(readFileSync(f, 'utf8'))))); return; }
  const n = Number(arg('seeds', 20)), seed0 = Number(arg('seed', 1));
  const seeds = Array.from({ length: n }, (_, i) => seed0 + i);
  const lijst = (k, d) => (arg(k) ? arg(k).split(',') : d);
  const bron = arg('bron', 'bank');
  const standaard = bron === 'gpx-a' ? Object.keys(GPX_ROUTES).filter((g) => g !== 'rte') : bron === 'gpx-b' ? OMGEVINGEN.map((o) => o.naam) : GEBIEDEN;
  const gevoeligheid = process.argv.includes('--gevoeligheid');
  const psets = gevoeligheid ? Object.fromEntries(Object.entries(gevoeligheidPsets()).filter(([k]) => k !== 'basis')) : { '': {} };
  const opts = { bron, omg: arg('omg') ? resolve(arg('omg')) : null, gebieden: lijst('gebieden', standaard), klassen: lijst('klassen', KLASSEN_LIJST),
    paden: lijst('paden', PADEN_LIJST).map(Number), seeds, werkers: Math.min(4, Number(arg('werkers', 4))), tmp: arg('tmp', tmpdir()), psets, gevoeligheid };
  const t0 = performance.now();
  const res = await draaiVervolg({ ...opts, voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/onderzoek/wegennet-vervolg.js ${process.argv.slice(2).join(' ')}`.trim();
  writeFileSync(arg('json', 'wegennet-vervolg.json'), JSON.stringify({ commit: commitInfo(), cmd, seeds, sec, hmm: HMM, drempelW3: DREMPEL_W3, ...opts, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.wegennetvervolg) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await vervolgJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  hoofd().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
