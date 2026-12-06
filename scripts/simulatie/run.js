#!/usr/bin/env node
// Ronde 4 Taak 3 (H9, M10): de simulatiebank. 7 gebieden × 5 telefoonklassen × 8 looppaden × seeds, per variant.
//   node scripts/simulatie/run.js [--seeds 20] [--seed 1] [--snel] [--werkers 6] [--varianten uit,aan] [--json uit.json] [--md uit.md] [--tmp map]
// - Eén job = gebied × pad × seed: het ware pad, de tijdlijn, de fixmomenten en de verzendgaten worden één keer gemaakt, de ruis per
//   telefoonklasse; daarna speelt ELKE variant exact dezelfde fixes af (zelfde seed → zelfde fixes, zelfde grondwaarheid).
// - De grondwaarheid (waarheid() uit vergelijk-adaptief: ≤ 10 m = gepasseerd, > 30 m = niet) hangt alleen af van het ware pad.
// - Meting per run met meet() uit vergelijk-adaptief, tegen de echte server-logica (draaiHike, in-memory database).
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir, availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { rng, projector, lijn, waarheid, tijdlijn, draaiHike, meet, pct } from '../vergelijk-adaptief.js';
import { OMGEVINGEN, laadOmgeving, ROOT } from './omgevingen.js';
import { maakGraaf } from './routes.js';
import { ruisVoor, omgevingsKaart, KLASSEN } from './ruis.js';
import { verzendTijden } from './netwerk.js';
import { maakPad, bereidVoor, PADEN } from './paden.js';
import { VARIANTEN, REFERENTIE, laadVariant, ruimVariantenOp } from './varianten.js';

export const T0 = Date.UTC(2026, 5, 6, 8, 0, 0); // gelijk aan T0 in vergelijk-adaptief (meet() rekent daarmee)
export const GEBIEDEN = OMGEVINGEN.map((o) => o.naam);
export const KLASSEN_LIJST = Object.keys(KLASSEN);
export const PADEN_LIJST = Object.keys(PADEN).map(Number);
export const SNEL = { gebieden: GEBIEDEN, klassen: ['T1', 'T2', 'T3'], paden: PADEN_LIJST, seeds: 1 };

// ---------- gebied voorbereiden (per werker één keer) ----------
const gebiedCache = new Map();
export function gebiedD(naam) {
  if (gebiedCache.has(naam)) return gebiedCache.get(naam);
  const o = laadOmgeving(naam);
  const P = projector(o.route[0]);
  const R = lijn(o.route.map(P.xy));
  const G = maakGraaf(o.wegen, o.route[0]);
  const kaart = omgevingsKaart(o);
  const cpsXY = o.checkpoints.map((c) => ({ ...P.xy(c), seq: c.seq, routeDistanceM: c.routeDistanceM }));
  const straatRichting = (lat, lon) => { // richting van het dichtstbijzijnde routestuk
    const q = P.xy({ lat, lon }); let best = 0, bd = Infinity;
    for (let i = 1; i < R.pts.length; i++) {
      const a = R.pts[i - 1], b = R.pts[i], bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
      const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * bx + (q.y - a.y) * by) / L2)) : 0;
      const d = Math.hypot(q.x - a.x - t * bx, q.y - a.y - t * by); if (d < bd) { bd = d; best = Math.atan2(by, bx); }
    }
    return best;
  };
  const D = { o, P, R, G, kaart, straatRichting, route: o.route.map((p) => [p.lat, p.lon]), routeLengthM: o.routeLengthM, cps: o.checkpoints, cpsXY,
    ...bereidVoor(G, R, cpsXY) };
  gebiedCache.set(naam, D);
  return D;
}

// ---------- één run: pad, grondwaarheid, fixes (los van de variant) ----------
/** → { pad, tl, phoneOnS, offset: 0, info, wh, tijden: [{t, s, lat, lon}], rcv: [ms], gaten, fixesVoor(klasse) } */
export function maakRun(D, padNr, seed) {
  const g = D.o.naam;
  const { pad, stops, phoneOnS, info } = maakPad(D, padNr, rng('pad', g, padNr, seed));
  const rt = rng('tijd', g, padNr, seed);
  const tl = tijdlijn(pad.length, rt, { stops });
  const wh = waarheid(pad, D.cpsXY);
  const iv = rt.range(3, 10); const tijden = [];
  for (let t = 0; t <= tl.duur; t += Math.max(1, iv + rt.range(-1, 1))) {
    const s = tl.sAt(t); if (s < phoneOnS) continue;
    const ll = D.P.ll(pad.at(s)); tijden.push({ t, s, lat: ll.lat, lon: ll.lon });
  }
  const gatOp = D.o.gaten ? () => true : (lat, lon) => D.kaart.bosOp(lat, lon);
  const { rcv, gaten } = verzendTijden(tijden, { gatOp, r: rng('net', g, padNr, seed), t0: T0 });
  const fixesVoor = (klasse) => {
    const n = ruisVoor({ omgevingSoort: D.kaart.soortOp, telefoonKlasse: klasse, rng: rng('ruis', g, padNr, klasse, seed), straatRichting: D.straatRichting });
    return tijden.map((x, i) => {
      const f = n.fout(x.lat, x.lon, x.t);
      return { lat: x.lat + f.dLat, lon: x.lon + f.dLon, accuracy: n.gemeld(f), ts: T0 + Math.round(x.t * 1000), rcv: rcv[i] };
    });
  };
  return { pad, tl, phoneOnS, offset: 0, info, wh, tijden, rcv, gaten, fixesVoor };
}

// ---------- één job: alle klassen × alle varianten ----------
const modCache = new Map();
async function modsVoor(naam, def, tmp) {
  const k = JSON.stringify(def);
  if (!modCache.has(k)) modCache.set(k, laadVariant(def, tmp));
  return modCache.get(k);
}
export const compact = (m, hits, extra) => ({ ...extra, TP: m.TP, FN: m.FN, FP: m.FP, TN: m.TN, onbeslist: m.onbeslist, nw: m.nietWaarneembaar,
  start: m.start.fout === undefined ? null : m.start.fout, startTelt: m.start.fout !== undefined, finish: m.finish.fout,
  offT: m.offRoute.terecht, offV: m.offRoute.vals, offEp: m.offRoute.episodes, offGemist: m.offRoute.gemist, cpT: m.geenCp.terecht, cpV: m.geenCp.vals,
  ms: m.msPerFix, n: m.verstuurd, hits });

/** Aantal seconden dat het ware pad verder dan offRouteM van de route ligt (grondwaarheid "van de route", zoals in meet()). */
export function offWaar(D, run, settings) {
  let n = 0; for (let t = 0; t <= run.tl.duur; t++) if (D.R.afstTot(run.pad.at(run.tl.sAt(t))) > settings.offRouteM) n++;
  return n;
}

export async function draaiJob({ gebied, padNr, seed, klassen, varianten, tmp = tmpdir() }) {
  const D = gebiedD(gebied);
  const run = maakRun(D, padNr, seed);
  // De grondwaarheid van klok en "van de route" hangt alleen af van de referentie-instellingen (ongepatchte server),
  // nooit van de instellingen of patches van een variant.
  const ref = await modsVoor(REFERENTIE, VARIANTEN[REFERENTIE], tmp);
  const meetSettings = { ...ref.DEFAULT_SETTINGS, ...VARIANTEN[REFERENTIE].settings };
  // per checkpoint: ruistype op die plek en de ware status (g gepasseerd, n niet, o onbeslist, w vóór de telefoon aan ging)
  const cpSoort = D.cps.map((c) => D.kaart.soortOp(c.lat, c.lon));
  const ws = run.wh.map((w) => (w.status === 'gepasseerd' ? (w.sPass < run.phoneOnS ? 'w' : 'g') : w.status === 'niet' ? 'n' : 'o')).join('');
  const uit = [];
  for (const klasse of klassen) {
    const fixes = run.fixesVoor(klasse);
    const v = {};
    for (const [naam, def] of Object.entries(varianten)) {
      const M = await modsVoor(naam, def, tmp);
      const settings = { ...def.settings };
      const r = draaiHike(M, { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings, teams: [{ fixes }] })[0];
      const st = r.clock.find((e) => e.type === 'start');
      v[naam] = compact(meet(D, run, r, meetSettings, run.wh), r.hits.map((h) => h.seq),
        { startAt: st ? (st.at - T0) / 1000 : null, offWaar: offWaar(D, run, meetSettings) });
    }
    const rv = v[REFERENTIE] ?? Object.values(v)[0];
    for (const x of Object.values(v)) { const h = new Set(x.hits); x.alleenRef = rv.hits.filter((s) => !h.has(s)).length; }
    uit.push({ gebied, klasse, pad: padNr, seed, padSoort: run.info.soort, cpSeq: D.cps.map((c) => c.seq), cpSoort, ws, gaten: run.gaten.length, gepasseerd: run.wh.filter((w) => w.status === 'gepasseerd').length, v });
  }
  return uit;
}

// ---------- bank ----------
/**
 * draaiBank({ varianten, seeds, deelset?, werkers, tmp, voortgang }) → resultaten[] (per gebied × klasse × pad × seed, in vaste volgorde).
 * varianten: { naam: def } of lijst met namen uit VARIANTEN. seeds: aantal (1..n) of lijst. deelset: { gebieden, klassen, paden }.
 */
export async function draaiBank({ varianten = ['uit', 'aan'], seeds = 20, deelset = {}, werkers = Math.max(1, availableParallelism()), tmp = tmpdir(), voortgang } = {}) {
  const V = Array.isArray(varianten) ? Object.fromEntries(varianten.map((n) => { if (!VARIANTEN[n]) throw new Error(`onbekende variant ${n}`); return [n, VARIANTEN[n]]; })) : varianten;
  for (const def of Object.values(V)) await laadVariant(def, tmp); // patches vooraf controleren
  const seedLijst = Array.isArray(seeds) ? seeds : Array.from({ length: seeds }, (_, i) => i + 1);
  const gebieden = deelset.gebieden ?? GEBIEDEN, klassen = deelset.klassen ?? KLASSEN_LIJST, paden = deelset.paden ?? PADEN_LIJST;
  const jobs = [];
  for (const gebied of gebieden) for (const padNr of paden) for (const seed of seedLijst) jobs.push({ gebied, padNr, seed, klassen, varianten: V, tmp });
  // zware gebieden (veel checkpoints) eerst, zodat de werkers samen eindigen
  const volgorde = jobs.map((j, i) => i).sort((a, b) => (jobs[a].gebied === 'abcoude' ? 0 : 1) - (jobs[b].gebied === 'abcoude' ? 0 : 1) || a - b);
  const res = new Array(jobs.length);
  if (werkers <= 1) { for (const i of volgorde) res[i] = await draaiJob(jobs[i]); }
  else {
    const ws = Array.from({ length: Math.min(werkers, jobs.length) }, () => new Worker(new URL(import.meta.url), { workerData: { simbank: true } }));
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
  }
  return res.flat();
}

// ---------- samenvatten en tabellen ----------
/**
 * Ratio ΣX/ΣN met een cluster-robuust 95 %-interval. Eén cluster = één gebied|pad|seed: de 5 klassen daarvan delen pad, tijdlijn en
 * verzendgaten en zijn dus niet onafhankelijk. Voor een gepaard verschil (teller mag negatief zijn) klem = false.
 */
export function ratioCI(teller, noemer, klem = true) {
  const N = noemer.reduce((a, b) => a + b, 0), X = teller.reduce((a, b) => a + b, 0), k = teller.length;
  if (!N) return { p: null, lo: null, hi: null, X, N };
  const p = X / N, nb = N / k;
  let s = 0; for (let i = 0; i < k; i++) s += ((teller[i] - p * noemer[i]) / nb) ** 2;
  const se = k > 1 ? Math.sqrt(s / (k * (k - 1))) : 0;
  const lo = p - 1.96 * se, hi = p + 1.96 * se;
  return { p, lo: klem ? Math.max(0, lo) : lo, hi: klem ? Math.min(1, hi) : hi, X, N };
}
/** Wilson-interval voor een aandeel. */
export function wilson(x, n) {
  if (!n) return { p: null, lo: null, hi: null, X: x, N: n };
  const z = 1.96, p = x / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), w = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { p, lo: (c - w) / d, hi: (c + w) / d, X: x, N: n };
}
export const cluster = (r) => `${r.gebied}|${r.pad}|${r.seed}`;
/** Tellingen per checkpoint uit de ware status en de hits (zelfde regels als meet()); soort = alleen checkpoints van dat ruistype. */
export function telCps(r, naam, soort = null) {
  const hits = new Set(r.v[naam].hits); const t = { TP: 0, FN: 0, FP: 0, TN: 0 };
  for (let i = 0; i < r.ws.length; i++) {
    if (soort && r.cpSoort[i] !== soort) continue;
    const h = hits.has(r.cpSeq[i]), w = r.ws[i];
    if (w === 'g') h ? t.TP++ : t.FN++; else if (w === 'n') h ? t.FP++ : t.TN++;
  }
  return t;
}
/** items: [{ r, soort }] → samenvatting voor variant naam, met gepaard verschil t.o.v. de referentie. */
export function samenvat(items, naam, refNaam = REFERENTIE) {
  items = items.filter((it) => it.r.v[naam]);
  const per = new Map();
  for (const it of items) {
    const k = cluster(it.r); const c = per.get(k) ?? { FN: 0, P: 0, FP: 0, Ni: 0, dFN: 0, dFP: 0 };
    const t = telCps(it.r, naam, it.soort), tr = it.r.v[refNaam] ? telCps(it.r, refNaam, it.soort) : t;
    c.FN += t.FN; c.P += t.TP + t.FN; c.FP += t.FP; c.Ni += t.FP + t.TN; c.dFN += t.FN - tr.FN; c.dFP += t.FP - tr.FP;
    per.set(k, c);
  }
  const cs = [...per.values()];
  const m = items.map((it) => it.r.v[naam]);
  const st = items.filter((it) => !it.soort).map((it) => it.r.v[naam]).filter((x) => x.startTelt);
  const som = (k) => (items.some((it) => it.soort) ? null : m.reduce((a, x) => a + x[k], 0));
  return { runs: items.length, clusters: cs.length,
    gemist: ratioCI(cs.map((c) => c.FN), cs.map((c) => c.P)), vals: ratioCI(cs.map((c) => c.FP), cs.map((c) => c.Ni)),
    dGemist: ratioCI(cs.map((c) => c.dFN), cs.map((c) => c.P), false), dVals: ratioCI(cs.map((c) => c.dFP), cs.map((c) => c.Ni), false),
    alleenRef: items.some((it) => it.soort) ? null : m.reduce((a, x) => a + x.alleenRef, 0),
    start: wilson(st.filter((x) => x.start != null && Math.abs(x.start) <= 30).length, st.length),
    offT: som('offT'), offV: som('offV'), cpT: som('cpT'), cpV: som('cpV'), msFix: pct(m.map((x) => x.ms), 0.5) };
}
const nl = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
/** Percentage met interval; bij 0 gebeurtenissen de bovengrens volgens de regel van drie (3/N). */
const pci = (c, f = 100, d = 1) => (c.p == null ? '–' : c.X === 0 ? `0 (≤ ${nl((3 / c.N) * f, 2)})` : `${nl(c.p * f, d)} (${nl(c.lo * f, d)}–${nl(c.hi * f, d)})`);
const pdiff = (c, naam, ref) => (naam === ref || c.p == null ? '–' : `${c.p * 100 >= 0 ? '+' : ''}${nl(c.p * 100, 2)} (${nl(c.lo * 100, 2)} tot ${nl(c.hi * 100, 2)})`);
const SLEUTEL = {
  omgeving: (r) => [[r.gebied, null]], klasse: (r) => [[r.klasse, null]], pad: (r) => [[r.pad, null]], omgevingKlasse: (r) => [[`${r.gebied} / ${r.klasse}`, null]],
  totaal: () => [['alle', null]], ruistype: (r) => [...new Set(r.cpSoort)].map((s) => [s, s]),
};
const KOP = { omgeving: 'omgeving', klasse: 'klasse', pad: 'pad', omgevingKlasse: 'omgeving / klasse', totaal: 'alles', ruistype: 'ruistype bij het checkpoint' };
/** Runs waarvoor het gevraagde pad in dat gebied niet bestaat (padSoort 'geen'), tellen niet mee. */
export const telt = (r) => r.padSoort !== 'geen';
/**
 * tabel(resultaten, { per, varianten? }) → markdown met de meetlat per groep en per variant.
 * per: 'omgeving' | 'klasse' | 'pad' | 'omgevingKlasse' | 'totaal' | 'ruistype' (per checkpoint naar de omgeving op die plek;
 * klokstart en meldingen gelden per run en staan daar niet bij).
 */
export function tabel(resultaten, { per = 'omgeving', varianten } = {}) {
  const sl = SLEUTEL[per]; if (!sl) throw new Error(`onbekende indeling ${per}`);
  const rs = resultaten.filter(telt);
  const namen = varianten ?? [...new Set(rs.flatMap((r) => Object.keys(r.v)))];
  const groepen = new Map();
  for (const r of rs) for (const [k, soort] of sl(r)) { if (!groepen.has(k)) groepen.set(k, []); groepen.get(k).push({ r, soort }); }
  const regels = [`| ${KOP[per]} | variant | runs | gemist % (95 %-int.) | Δ gemist t.o.v. ${REFERENTIE} (pp, 95 %-int.) | vals per 100 niet-gepasseerd (95 %-int.) | Δ vals t.o.v. ${REFERENTIE} (per 100) | alleen-referentie | klokstart ± 30 s % (95 %-int.) | van de route terecht / vals | geen-cp terecht / vals | ms per fix (med.) |`,
    '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const [k, g] of groepen) for (const n of namen) {
    const s = samenvat(g, n);
    regels.push(`| ${k} | ${n} | ${s.runs} | ${pci(s.gemist)} | ${pdiff(s.dGemist, n, REFERENTIE)} | ${pci(s.vals)} | ${pdiff(s.dVals, n, REFERENTIE)} | ${s.alleenRef ?? '–'} | ${pci(s.start)} | ${s.offT ?? '–'} / ${s.offV ?? '–'} | ${s.cpT ?? '–'} / ${s.cpV ?? '–'} | ${nl(s.msFix, 2)} |`);
  }
  return regels.join('\n');
}

// ---------- hoofdprogramma ----------
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
async function main() {
  const snel = process.argv.includes('--snel');
  const n = Number(arg('seeds', snel ? SNEL.seeds : 20)), seed0 = Number(arg('seed', 1));
  const seeds = Array.from({ length: n }, (_, i) => seed0 + i);
  const varianten = arg('varianten', 'uit,aan').split(',');
  const werkers = Number(arg('werkers', availableParallelism())), tmp = arg('tmp', tmpdir());
  let commit = null;
  try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server scripts/simulatie', { cwd: ROOT }).toString().trim()) commit += ' + niet-gecommitte wijzigingen'; } catch { /* geen git */ }
  const t0 = performance.now();
  const deelset = snel ? { gebieden: SNEL.gebieden, klassen: SNEL.klassen, paden: SNEL.paden } : {};
  const res = await draaiBank({ varianten, seeds, deelset, werkers, tmp,
    voortgang: (k, tot) => { if (k % 20 === 0 || k === tot) process.stderr.write(`${k}/${tot} jobs (${Math.round((performance.now() - t0) / 1000)} s)\n`); } });
  const sec = Math.round((performance.now() - t0) / 1000);
  const cmd = `node scripts/simulatie/run.js ${process.argv.slice(2).join(' ')}`.trim();
  const geen = res.filter((r) => !telt(r));
  const md = [`# Simulatiebank (commit ${commit}, ${new Date().toISOString().slice(0, 10)})`,
    `Commando: \`${cmd}\`. Seeds ${seeds[0]}–${seeds.at(-1)}, ${werkers} werkers, rekentijd ${sec} s, ${res.length} runs per variant.`,
    geen.length ? `Niet meegeteld (pad bestaat niet in dat gebied): ${[...new Set(geen.map((r) => `${r.gebied} pad ${r.pad}`))].join(', ')}.` : '',
    '\n## Totaal', tabel(res, { per: 'totaal' }), '\n## Per omgeving', tabel(res, { per: 'omgeving' }), '\n## Per telefoonklasse', tabel(res, { per: 'klasse' }),
    '\n## Per looppad', tabel(res, { per: 'pad' }), '\n## Per ruistype bij het checkpoint', tabel(res, { per: 'ruistype' }), '\n## Per omgeving en klasse', tabel(res, { per: 'omgevingKlasse' })].join('\n');
  if (arg('md')) writeFileSync(arg('md'), md); else console.log(md);
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ commit, cmd, seeds, werkers, sec, resultaten: res }));
  process.stderr.write(`klaar in ${sec} s\n`);
}

if (!isMainThread && workerData?.simbank) {
  parentPort.on('message', async ({ i, job }) => {
    try { parentPort.postMessage({ i, r: await draaiJob(job) }); } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => ruimVariantenOp(arg('tmp', tmpdir())));
}
