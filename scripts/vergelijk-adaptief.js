#!/usr/bin/env node
// Vergelijkingstest adaptief afstrepen (instelling gpsAdaptief) — opdracht E na ronde 3. Meet, verandert niets aan de functie.
//
// Eén commando (alles, deterministisch):
//   node scripts/vergelijk-adaptief.js --seeds 30 [--db <kopie.db>] [--deel ABC] [--seeds-b 10] [--seeds-c 15]
//        [--json uit.json] [--md uit.md] [--tmp <map voor varianten>]
//
// - Draait in-process de echte server-logica (createTracking + createAlertLoop, repo op een verse in-memory database,
//   geïnjecteerde klok, alertLoop-tik elke 5 s), zoals scripts/replay-hike.js. Elke run twee keer met precies dezelfde
//   fixes: gpsAdaptief false en true.
// - Deel A: synthetische hikes op de demoroute Abcoude (test/fixtures) met grondwaarheid. 6 looppaden × 9 GPS-ruismodellen
//   (G0–G8) × --seeds. Zie PADEN en RUIS hieronder.
// - Deel B (alleen met --db): replay van de afgeronde hikes in een DB-KOPIE (alleen-lezen) uit vs aan, en dezelfde echte
//   sporen verslechterd met G1–G5 (--seeds-b), met origineel + uit als referentie. Uitvoer zonder namen of coördinaten.
// - Deel C: gevoeligheid van de constanten in server/logic/adaptief.js. Daarvoor kopieert het script server/ naar een tijdelijke
//   map (--tmp, standaard de systeem-tempmap), past daar alleen de constanten aan en laadt die kopie. De echte code blijft
//   onaangeroerd. Past een patch niet meer (code veranderd), dan stopt het script met een fout.
// - Uitvoer: markdown-tabellen (--md, anders stdout) en ruwe cijfers (--json). Nooit echte GPS-data naar git.
import { readFileSync, writeFileSync, cpSync, rmSync, mkdtempSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

// Ronde 4 Taak 12: adaptief afstrepen (variant `aan`) werkt alleen met HT_GPS_ADAPTIEF=1; deze meting draait altijd met de vlag.
// Gelezen bij elke aanroep, dus hier zetten volstaat (ook voor de werkers, die dit bestand opnieuw laden).
process.env.HT_GPS_ADAPTIEF = '1';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const T0 = Date.UTC(2026, 5, 6, 8, 0, 0);
const TICK_MS = 5000;
const UPLOAD_S = 15;

// ---------- toeval (deterministisch) ----------
/** Deterministische generator uit willekeurige sleutels (FNV-1a → mulberry32). */
export function rng(...keys) {
  let h = 2166136261;
  for (const ch of keys.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  const u = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => { let x = 0; while (!x) x = u(); return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * u()); };
  return { u, gauss, range: (lo, hi) => lo + (hi - lo) * u() };
}

// ---------- meetkunde (lokaal vlak in meters) ----------
export function projector(o) {
  const k = 111195 * Math.cos((o.lat * Math.PI) / 180);
  return { xy: (p) => ({ x: (p.lon - o.lon) * k, y: (p.lat - o.lat) * 111195 }),
    ll: (q) => ({ lat: o.lat + q.y / 111195, lon: o.lon + q.x / k }) };
}
export const afst = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function segAfst(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by);
}
/** Polylijn met booglengte. */
export function lijn(pts) {
  const p = pts.filter((q, i) => i === 0 || afst(q, pts[i - 1]) > 1e-6);
  const cum = [0];
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + afst(p[i - 1], p[i]));
  const length = cum.at(-1);
  const at = (s) => {
    s = Math.max(0, Math.min(length, s));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const L = cum[hi] - cum[lo], f = L > 0 ? (s - cum[lo]) / L : 0;
    return { x: p[lo].x + f * (p[hi].x - p[lo].x), y: p[lo].y + f * (p[hi].y - p[lo].y) };
  };
  const slice = (s0, s1) => [at(s0), ...p.filter((_, i) => cum[i] > s0 && cum[i] < s1), at(s1)];
  const afstTot = (q) => { let m = Infinity; for (let i = 1; i < p.length; i++) m = Math.min(m, segAfst(q, p[i - 1], p[i])); return m; };
  return { pts: p, cum, length, at, slice, afstTot };
}

// ---------- grondwaarheid ----------
/**
 * Per checkpoint (in volgorde van seq): 'gepasseerd' (pad komt ≤ pass m), 'niet' (pad blijft > niet m weg) of 'onbeslist'.
 * Komt het pad meerdere keren langs (lus), dan telt de eerste passage ná de vorige gepasseerde checkpoint (min. 20 m terug);
 * alleen een passage daarvóór (buiten volgorde) = 'onbeslist'. sPass = booglengte van het dichtstbijzijnde punt in die passage.
 */
export function waarheid(pad, cps, { pass = 10, niet = 30, stap = 1 } = {}) {
  let sLaatst = 0;
  return cps.map((c) => {
    let min = Infinity; const vensters = []; let cur = null;
    for (let s = 0; s <= pad.length + stap; s += stap) {
      const sc = Math.min(s, pad.length), d = afst(pad.at(sc), c);
      if (d < min) min = d;
      if (d <= pass) { if (!cur) vensters.push(cur = { best: Infinity, s: sc }); if (d < cur.best) { cur.best = d; cur.s = sc; } } else cur = null;
    }
    if (min > niet) return { status: 'niet', sPass: null, minM: min };
    if (!vensters.length) return { status: 'onbeslist', sPass: null, minM: min };
    const v = vensters.find((w) => w.s >= sLaatst - 20);
    if (!v) return { status: 'onbeslist', sPass: null, minM: min, buitenVolgorde: true };
    sLaatst = v.s;
    return { status: 'gepasseerd', sPass: v.s, minM: min };
  });
}

/** Tijdlijn: booglengte per seconde (snelheid ± variatie, stops). */
export function tijdlijn(lengte, r, { vMin = 1.2, vMax = 1.6, stops = [] } = {}) {
  const v0 = r.range(vMin, vMax);
  const S = [0];
  let s = 0, z = 0;
  const todo = [...stops].sort((a, b) => a.s - b.s);
  for (let t = 1; s < lengte || todo.length; t++) {
    if (todo.length && s >= todo[0].s) { for (let k = 0; k < todo[0].dur; k++) S.push(s); todo.shift(); continue; }
    z = 0.98 * z + Math.sqrt(1 - 0.98 ** 2) * r.gauss();
    s = Math.min(lengte, s + v0 * (1 + 0.1 * z));
    S.push(s);
    if (s >= lengte && !todo.length) break;
    if (t > 1e6) throw new Error('tijdlijn loopt niet af');
  }
  const sAt = (t) => { if (t <= 0) return S[0]; const i = Math.floor(t); if (i >= S.length - 1) return S.at(-1); return S[i] + (t - i) * (S[i + 1] - S[i]); };
  const tAt = (sq) => { let lo = 0, hi = S.length - 1; if (S[hi] < sq) return null; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] >= sq) hi = m; else lo = m; }
    return S[lo] >= sq ? lo : lo + (sq - S[lo]) / ((S[hi] - S[lo]) || 1); };
  return { S, duur: S.length - 1, sAt, tAt };
}

export const pct = (xs, p) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))]; };

// ---------- looppaden ----------
const tangent = (L, s) => { const a = L.at(s - 15), b = L.at(s + 15), n = afst(a, b) || 1; return { x: (b.x - a.x) / n, y: (b.y - a.y) / n }; };
export const PADEN = {
  1: 'route netjes volgen',
  2: 'twee stukken afsnijden (rechte lijn; checkpoints > 30 m echt gemist)',
  3: 'parallel pad 15–40 m naast de route (400–800 m)',
  4: 'verkeerd lopen bij een bocht (180–300 m rechtdoor) en terug',
  5: 'pauze van 3–8 min bij een checkpoint',
  6: 'telefoon pas aan na 15–40 % van de route',
};
/** Bouwt het ware pad (lijn), stops en het aanzetpunt van de telefoon. */
export function maakPad(nr, R, cpsXY, r) {
  const L = R.length, stops = [{ s: 0, dur: 60 }];
  let pad = R, phoneOnS = 0;
  if (nr === 2) {
    const delen = [];
    for (let poging = 0; delen.length < 2 && poging < 500; poging++) {
      const s0 = r.range(0.1, 0.85) * L, s1 = s0 + r.range(150, 400);
      if (delen.some(([a, b]) => s0 < b + 100 && s1 > a - 100)) continue;
      const A = R.at(s0), B = R.at(s1);
      const koorde = lijn([A, B]);
      if (cpsXY.some((c) => c.routeDistanceM > s0 + 20 && c.routeDistanceM < s1 - 20 && koorde.afstTot(c) > 30)) delen.push([s0, s1]);
    }
    delen.sort((a, b) => a[0] - b[0]);
    const pts = []; let pos = 0;
    for (const [a, b] of delen) { pts.push(...R.slice(pos, a)); pos = b; }
    pts.push(...R.slice(pos, L));
    pad = lijn(pts);
  } else if (nr === 3) {
    const s0 = r.range(0.1, 0.8) * L, s1 = s0 + r.range(400, 800), o = r.range(15, 40) * (r.u() < 0.5 ? -1 : 1);
    const pts = [...R.slice(0, s0)];
    for (let s = s0; s <= s1; s += 5) {
      const ramp = Math.min(1, (s - s0) / 30, (s1 - s) / 30), q = R.at(s), t = tangent(R, s);
      pts.push({ x: q.x - t.y * o * ramp, y: q.y + t.x * o * ramp });
    }
    pts.push(...R.slice(s1, L));
    pad = lijn(pts);
  } else if (nr === 4) {
    const kand = cpsXY.filter((c) => c.routeDistanceM > 0.15 * L && c.routeDistanceM < 0.85 * L).filter((c) => {
      const a = tangent(R, c.routeDistanceM - 20), b = tangent(R, c.routeDistanceM + 20);
      return a.x * b.x + a.y * b.y < Math.cos(Math.PI / 4);
    });
    const c = kand[Math.floor(r.u() * kand.length)], sc = c.routeDistanceM, D = r.range(180, 300);
    const dir = tangent(R, sc - 20), q = R.at(sc), ver = { x: q.x + dir.x * D, y: q.y + dir.y * D };
    pad = lijn([...R.slice(0, sc), ver, q, ...R.slice(sc, L)]);
  } else if (nr === 5) {
    const c = cpsXY[Math.floor(r.range(0.15, 0.85) * cpsXY.length)];
    stops.push({ s: c.routeDistanceM, dur: Math.round(r.range(180, 480)) });
  } else if (nr === 6) {
    phoneOnS = r.range(0.15, 0.4) * L;
  }
  stops.push({ s: pad.length, dur: 60 });
  return { pad, stops, phoneOnS };
}

// ---------- GPS-ruis ----------
export const RUIS = {
  G0: 'goed (accuracy 3–6 m)', G1: 'gemiddeld (8–15 m)', G2: 'slecht (15–30 m)', G3: 'heel slecht (25–60 m, deels > 50)',
  G4: 'bos/multipath (bias 10–25 m, accuracy 5–10 te laag)', G5: 'uitschieters (2–5 % op 50–200 m, accuracy 5–15)',
  G6: 'gemengd (1 slechte G2-telefoon + 3 goede G0 in één hike)', G7: 'vaste accuracy 4 m, echte fout 10–20 m',
  G8: 'G1 en 30 % zonder accuracy (null)',
};
const SIG = 1.5096; // Rayleigh: 68 % van de fouten ≤ accuracy
/** Ruisgenerator: (dt s) → { e:{x,y}, a } met in de tijd samenhangende fout (AR(1), τ = 30 s). */
export function ruis(model, r) {
  let ex = 0, ey = 0, z = r.gauss(), first = true;
  const band = { G0: [3, 6], G1: [8, 15], G2: [15, 30], G3: [25, 60], G8: [8, 15] }[model];
  const bias = { m: r.range(10, 25), th: r.range(0, 2 * Math.PI) };
  const pOut = r.range(0.02, 0.05), s7 = r.range(7, 13);
  return (dt) => {
    const rho = first ? 0 : Math.exp(-dt / 30); first = false;
    const w = Math.sqrt(1 - rho * rho);
    z = Math.max(-1.7, Math.min(1.7, 0.97 * z + 0.243 * r.gauss()));
    const u = 0.5 + z / 3.4; // 0..1, traag
    const ar = (sigma) => { ex = rho * ex + w * sigma * r.gauss(); ey = rho * ey + w * sigma * r.gauss(); return { x: ex, y: ey }; };
    if (band) {
      const a = band[0] + (band[1] - band[0]) * u;
      const e = ar(a / SIG);
      const acc = model === 'G8' && r.u() < 0.3 ? null : Math.round(a * 10) / 10;
      return { e, a: acc };
    }
    if (model === 'G4') {
      bias.m = Math.max(10, Math.min(25, bias.m + 0.3 * r.gauss())); bias.th += 0.035 * r.gauss();
      const e = ar(3);
      return { e: { x: e.x + bias.m * Math.cos(bias.th), y: e.y + bias.m * Math.sin(bias.th) }, a: Math.round((5 + 5 * u) * 10) / 10 };
    }
    if (model === 'G5') {
      const a = 4 + 6 * u, e = ar(a / SIG);
      if (r.u() < pOut) { const d = r.range(50, 200), th = r.range(0, 2 * Math.PI); return { e: { x: d * Math.cos(th), y: d * Math.sin(th) }, a: Math.round(r.range(5, 15)) }; }
      return { e, a: Math.round(a * 10) / 10 };
    }
    if (model === 'G7') return { e: ar(s7), a: 4 };
    throw new Error(`onbekend ruismodel ${model}`);
  };
}

// ---------- modules (echt of variant) ----------
const PATCHES = {
  aRef: (src, v) => src.replace(/export const A_REF_M = [\d.]+;/, `export const A_REF_M = ${v};`),
  k: (src, v) => src.replace(/export const K = [\d.]+;/, `export const K = ${v};`),
  rMax: (src, v) => src.replace('Math.min(R_MAX_M, 2 * s.radiusM)', 'R_MAX_M').replace(/export const R_MAX_M = [\d.]+;/, `export const R_MAX_M = ${v};`),
  mMax: (src, v) => src.replace(/Math\.min\([\d.]+ \* tol,/, `Math.min(${v} * tol,`),
};
/** De huidige constanten uit server/logic/adaptief.js (voor deel C). */
export function basisConstanten(src = readFileSync(join(ROOT, 'server/logic/adaptief.js'), 'utf8')) {
  const num = (re, wat) => { const m = src.match(re); if (!m) throw new Error(`${wat} niet gevonden in adaptief.js — script bijwerken`); return Number(m[1]); };
  return { aRef: num(/export const A_REF_M = ([\d.]+);/, 'A_REF_M'), k: num(/export const K = ([\d.]+);/, 'K'),
    rMax: num(/export const R_MAX_M = ([\d.]+);/, 'R_MAX_M'), mMax: num(/Math\.min\(([\d.]+) \* tol,/, 'match-bovengrens') };
}
const tempDirs = [];
export async function laad(variant = null, tmp = tmpdir()) {
  let base = join(ROOT, 'server');
  if (variant && Object.keys(variant).length) {
    const dir = mkdtempSync(join(tmp, `vergelijk-adaptief-${process.pid}-`)); tempDirs.push(dir);
    cpSync(join(ROOT, 'server'), join(dir, 'server'), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
    const f = join(dir, 'server', 'logic', 'adaptief.js');
    let src = readFileSync(f, 'utf8');
    for (const [k, v] of Object.entries(variant)) {
      const na = PATCHES[k](src, v);
      if (na === src) throw new Error(`Patch ${k}=${v} past niet meer op server/logic/adaptief.js — script bijwerken`);
      src = na;
    }
    writeFileSync(f, src);
    base = join(dir, 'server');
  }
  const imp = (p) => import(pathToFileURL(join(base, p)).href);
  const [{ openDb }, { createRepo, DEFAULT_SETTINGS }, { createTracking }, { createAlertLoop }] = await Promise.all([
    imp('db/index.js'), imp('db/repo.js'), imp('services/tracking.js'), imp('services/alertLoop.js')]);
  return { openDb, createRepo, DEFAULT_SETTINGS, createTracking, createAlertLoop };
}
// Werkers delen process.pid; de hoofdthread ruimt aan het eind alle varianten van dit proces op.
const opruimen = (tmp = tmpdir()) => {
  for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  for (const n of readdirSync(tmp)) if (n.startsWith(`vergelijk-adaptief-${process.pid}-`)) rmSync(join(tmp, n), { recursive: true, force: true });
};

// ---------- motor: één hike in-process ----------
/** teams: [{ fixes: [{lat,lon,accuracy,ts,rcv}] }] → per team { hits, clock, alerts, ms, n }. */
export function draaiHike(M, { route, routeLengthM, cps, settings, teams }) {
  const repo = M.createRepo(M.openDb(':memory:'));
  const id = repo.createHike({ name: 'Vergelijk', settings: { ...M.DEFAULT_SETTINGS, ...settings } });
  repo.setRoute(id, route, routeLengthM);
  repo.replaceCheckpoints(id, cps);
  const ids = teams.map((_, i) => repo.createTeam({ hikeId: id, name: `T${i + 1}`, color: ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars'][i], code: `V${String(i).padStart(5, '0')}` }));
  const all = teams.flatMap((t, i) => t.fixes.map((f) => ({ ...f, ti: i }))).sort((a, b) => a.rcv - b.rcv || a.ti - b.ti || a.ts - b.ts);
  const clock = { t: (all[0]?.rcv ?? T0) - 60_000 };
  repo.setHikeStatus(id, 'active', clock.t);
  const alerts = [];
  const noop = () => {};
  const realtime = { emitLocation: noop, emitProgress: noop, emitClock: noop, emitHike: noop, emitAlert: (_h, a) => alerts.push(a) };
  const tracking = M.createTracking({ repo, realtime, now: () => clock.t });
  const loop = M.createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  let next = clock.t + TICK_MS;
  const advance = (to) => { while (next <= to) { clock.t = next; loop.tick(); next += TICK_MS; } clock.t = Math.max(clock.t, to); };
  const ms = teams.map(() => 0);
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j].ti === all[i].ti && all[j].rcv === all[i].rcv) j++;
    advance(all[i].rcv);
    const t0 = performance.now();
    tracking.ingest({ role: 'team', teamId: ids[all[i].ti], hikeId: id }, all.slice(i, j).map(({ lat, lon, accuracy, ts }) => ({ lat, lon, accuracy, ts })));
    ms[all[i].ti] += performance.now() - t0;
    i = j;
  }
  advance((all.at(-1)?.rcv ?? clock.t) + 120_000);
  return ids.map((tid, i) => ({
    hits: repo.listHits(tid).map((h) => ({ seq: h.checkpointSeq, at: h.at })),
    clock: repo.listClockEvents(tid).map((e) => ({ type: e.type, at: e.at })),
    alerts: alerts.filter((a) => a.teamId === tid).map((a) => ({ kind: a.kind, at: a.createdAt })),
    ms: ms[i], n: teams[i].fixes.length, opgeslagen: repo.listFixes({ hikeId: id, teamId: tid }).length,
  }));
}

// ---------- deel A ----------
let DEMO = null;
async function demo() {
  if (DEMO) return DEMO;
  const { parseGpx } = await import(pathToFileURL(join(ROOT, 'server/geo/gpx.js')).href);
  const { findJunctions } = await import(pathToFileURL(join(ROOT, 'server/geo/junctions.js')).href);
  const { routeIndex } = await import(pathToFileURL(join(ROOT, 'server/geo/route.js')).href);
  const g = parseGpx(readFileSync(join(ROOT, 'test/fixtures/demo-route.gpx'), 'utf8'));
  const cps = findJunctions(g.points, JSON.parse(readFileSync(join(ROOT, 'test/fixtures/demo-overpass.json'), 'utf8')), { matchToleranceM: 12, mergeM: 5 });
  const P = projector(g.points[0]);
  const R = lijn(g.points.map(P.xy));
  DEMO = { route: g.points.map((p) => [p.lat, p.lon]), routeLengthM: routeIndex(g.points).cum.at(-1), cps, P, R,
    cpsXY: cps.map((c) => ({ ...P.xy(c), seq: c.seq, routeDistanceM: c.routeDistanceM })) };
  return DEMO;
}

/** Maakt één synthetische patrouille: ware tijdlijn + fixes met ruis. */
export function maakTeam(D, padNr, model, seed, teamNr = 0, padR = null) {
  const pr = padR ?? rng('pad', padNr, seed);
  const { pad, stops, phoneOnS } = maakPad(padNr, D.R, D.cpsXY, pr);
  const rt = rng('tijd', padNr, model, seed, teamNr), rn = rng('ruis', padNr, model, seed, teamNr);
  const tl = tijdlijn(pad.length, rt, { stops });
  const offset = teamNr * 120; // gespreide start in G6
  const iv = rt.range(3, 10), noise = ruis(model, rn);
  const fixes = [];
  let last = null;
  for (let t = 0; t <= tl.duur; t += Math.max(1, iv + rt.range(-1, 1))) {
    const s = tl.sAt(t);
    if (s < phoneOnS) continue;
    const q = pad.at(s), { e, a } = noise(last == null ? 0 : t - last); last = t;
    const ll = D.P.ll({ x: q.x + e.x, y: q.y + e.y });
    const ts = T0 + Math.round((offset + t) * 1000);
    fixes.push({ lat: ll.lat, lon: ll.lon, accuracy: a, ts, rcv: T0 + (Math.floor((offset + t) / UPLOAD_S) + 1) * UPLOAD_S * 1000 + 1000 });
  }
  return { pad, tl, phoneOnS, offset, fixes, padR: pr };
}

/** Meet één patrouille tegen de grondwaarheid. */
export function meet(D, team, uit, settings, wh) {
  const { pad, tl, phoneOnS, offset } = team;
  const tAbs = (t) => T0 + (offset + t) * 1000;
  const tRel = (at) => (at - T0) / 1000 - offset;
  const hitBy = new Map(uit.hits.map((h) => [h.seq, h.at]));
  const m = { TP: 0, FN: 0, FP: 0, TN: 0, onbeslist: 0, onbeslistHit: 0, nietWaarneembaar: 0, vertraging: [], vertragingM: [] };
  D.cps.forEach((c, i) => {
    const w = wh[i];
    if (w.status === 'gepasseerd' && w.sPass < phoneOnS) { m.nietWaarneembaar++; return; }
    const hit = hitBy.get(c.seq);
    if (w.status === 'onbeslist') { m.onbeslist++; if (hit != null) m.onbeslistHit++; return; }
    if (w.status === 'gepasseerd') {
      if (hit == null) { m.FN++; return; }
      m.TP++;
      const tp = tl.tAt(w.sPass), th = tRel(hit);
      m.vertraging.push(th - tp); m.vertragingM.push(tl.sAt(th) - w.sPass);
    } else if (hit != null) m.FP++; else m.TN++;
  });
  // klok
  const start = pad.at(0), finish = D.R.at(D.R.length);
  let tStart = null, tFinish = null;
  for (let t = 0; t <= tl.duur; t++) {
    const q = pad.at(tl.S[t]);
    if (tStart == null && afst(q, start) > settings.startRadiusM) tStart = t;
    if (tFinish == null && tl.S[t] >= pad.length / 2 && afst(q, finish) <= settings.radiusM) tFinish = t;
  }
  const st = uit.clock.find((e) => e.type === 'start'), sp = uit.clock.find((e) => e.type === 'stop');
  m.start = phoneOnS > 0 ? { waar: null, gemeten: st ? 1 : 0 } : { fout: st ? tRel(st.at) - tStart : null };
  m.finish = { fout: sp && tFinish != null ? tRel(sp.at) - tFinish : null };
  // meldingen
  const dRoute = (t) => D.R.afstTot(pad.at(tl.sAt(t)));
  const offSec = [];
  for (let t = 0; t <= tl.duur; t++) offSec.push(dRoute(t) > settings.offRouteM);
  const winOff = settings.offRouteMinutes * 60;
  m.offRoute = { terecht: 0, vals: 0, gemist: 0, episodes: 0 };
  for (const a of uit.alerts.filter((x) => x.kind === 'off_route')) {
    const c = Math.round(tRel(a.at)); let n = 0, tot = 0;
    for (let t = Math.max(0, c - winOff); t <= Math.min(tl.duur, c); t++) { tot++; if (offSec[t]) n++; }
    if (tot && n / tot >= 2 / 3) m.offRoute.terecht++; else m.offRoute.vals++;
  }
  for (let t = 0; t <= tl.duur;) {
    if (!offSec[t]) { t++; continue; }
    let e = t; while (e <= tl.duur && offSec[e]) e++;
    if (e - t > winOff + 60 && tl.sAt(t) >= phoneOnS) {
      m.offRoute.episodes++;
      if (!uit.alerts.some((a) => a.kind === 'off_route' && tRel(a.at) >= t && tRel(a.at) <= e + 120)) m.offRoute.gemist++;
    }
    t = e;
  }
  const passT = wh.filter((w) => w.status === 'gepasseerd').map((w) => tl.tAt(w.sPass));
  m.geenCp = { terecht: 0, vals: 0 };
  for (const a of uit.alerts.filter((x) => x.kind === 'no_checkpoint')) {
    const c = tRel(a.at);
    // Terecht als de laatste echte passage vóór de melding minstens alertMinutes − 60 s geleden was (60 s marge: afstrepen gebeurt
    // vaak al vóór het dichtstbijzijnde punt).
    const vorige = Math.max(0, ...passT.filter((t) => t <= c));
    if (c - vorige >= settings.alertMinutes * 60 - 60) m.geenCp.terecht++; else m.geenCp.vals++;
  }
  m.msPerFix = uit.n ? uit.ms / uit.n : 0;
  m.opgeslagen = uit.opgeslagen; m.verstuurd = uit.n;
  return m;
}

const MODELLEN = ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'];
/** Eén combinatie pad × model × seed, uit én aan (of alleen de gegeven varianten). Geeft per variant per team metingen. */
const modCache = new Map();
async function modsVoor(patch, tmp) {
  const k = JSON.stringify(patch);
  if (!modCache.has(k)) modCache.set(k, await laad(patch, tmp));
  return modCache.get(k);
}
/** varianten: { naam: { patch, settings } } */
async function runA(D, padNr, model, seed, varianten, tmp) {
  const nTeams = model === 'G6' ? 4 : 1;
  const padR = rng('pad', padNr, seed);
  const teams = [];
  for (let i = 0; i < nTeams; i++) {
    // pad-generator per team opnieuw met dezelfde sleutel → zelfde geometrie voor alle teams
    teams.push(maakTeam(D, padNr, model === 'G6' ? (i === 0 ? 'G2' : 'G0') : model, seed, i, rng('pad', padNr, seed)));
  }
  void padR;
  const wh = teams.map((t) => waarheid(t.pad, D.cpsXY));
  const out = {};
  for (const [naam, { patch, settings }] of Object.entries(varianten)) {
    const M = await modsVoor(patch, tmp);
    const s = { ...M.DEFAULT_SETTINGS, ...settings };
    const res = draaiHike(M, { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings, teams: teams.map((t) => ({ fixes: t.fixes })) });
    out[naam] = res.map((r, i) => ({ ...meet(D, teams[i], r, s, wh[i]), hits: r.hits.map((h) => h.seq) }));
  }
  return out;
}

// ---------- aggregatie ----------
function leeg() { return { runs: 0, TP: 0, FN: 0, FP: 0, TN: 0, onbeslist: 0, onbeslistHit: 0, nietWaarneembaar: 0, vertraging: [], vertragingM: [],
  startFout: [], startOntbreekt: 0, finishFout: [], finishOntbreekt: 0, offT: 0, offV: 0, offGemist: 0, offEp: 0, cpT: 0, cpV: 0, ms: [], verstuurd: 0, opgeslagen: 0 }; }
function voegToe(a, m) {
  a.runs++; for (const k of ['TP', 'FN', 'FP', 'TN', 'onbeslist', 'onbeslistHit', 'nietWaarneembaar', 'verstuurd', 'opgeslagen']) a[k] += m[k];
  a.vertraging.push(...m.vertraging); a.vertragingM.push(...m.vertragingM);
  if (m.start.fout !== undefined) { if (m.start.fout == null) a.startOntbreekt++; else a.startFout.push(m.start.fout); }
  if (m.finish.fout == null) a.finishOntbreekt++; else a.finishFout.push(m.finish.fout);
  a.offT += m.offRoute.terecht; a.offV += m.offRoute.vals; a.offGemist += m.offRoute.gemist; a.offEp += m.offRoute.episodes;
  a.cpT += m.geenCp.terecht; a.cpV += m.geenCp.vals; a.ms.push(m.msPerFix);
}
const nl = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ','));
const pc = (n, d) => (d ? nl((100 * n) / d) + ' %' : '–');
function samenvat(a) {
  return { runs: a.runs, gemist: pc(a.FN, a.TP + a.FN), vals: pc(a.FP, a.FP + a.TN), FN: a.FN, FP: a.FP, TP: a.TP,
    recall: a.TP + a.FN ? a.TP / (a.TP + a.FN) : null, precisie: a.TP + a.FP ? a.TP / (a.TP + a.FP) : null,
    vMed: pct(a.vertraging, 0.5), vP90: pct(a.vertraging, 0.9), vMedM: pct(a.vertragingM, 0.5), vP90M: pct(a.vertragingM, 0.9),
    onbeslist: a.onbeslist, onbeslistHit: a.onbeslistHit,
    start30: a.startFout.length + a.startOntbreekt ? a.startFout.filter((x) => Math.abs(x) <= 30).length / (a.startFout.length + a.startOntbreekt) : null,
    startMed: pct(a.startFout.map(Math.abs), 0.5), finishOk: a.runs ? (a.runs - a.finishOntbreekt) / a.runs : null, finishMed: pct(a.finishFout.map(Math.abs), 0.5),
    offT: a.offT, offV: a.offV, offGemist: a.offGemist, offEp: a.offEp, cpT: a.cpT, cpV: a.cpV, msFix: pct(a.ms, 0.5), msFixMax: Math.max(...a.ms),
    weg: a.verstuurd - a.opgeslagen };
}

function tabelA(rijen) {
  const kop = '| pad | stand | runs | gemist (FN) | vals afgestreept (FP) | onbeslist (hit) | vertraging med / p90 (s) | idem (m) | start ±30 s (med \|fout\| s) | finish | van de route terecht / vals / episodes gemist | geen-cp terecht / vals | ms/fix |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  return [kop, ...rijen.map(([pad, stand, s]) => `| ${pad} | ${stand} | ${s.runs} | ${s.gemist} (${s.FN}) | ${s.vals} (${s.FP}) | ${s.onbeslist} (${s.onbeslistHit}) | ${nl(s.vMed)} / ${nl(s.vP90)} | ${nl(s.vMedM)} / ${nl(s.vP90M)} | ${s.start30 == null ? '–' : pc(s.start30, 1)} (${nl(s.startMed, 0)}) | ${s.finishOk == null ? '–' : pc(s.finishOk, 1)} | ${s.offT} / ${s.offV} / ${s.offGemist} van ${s.offEp} | ${s.cpT} / ${s.cpV} | ${nl(s.msFix, 2)} |`)].join('\n');
}

// ---------- deel B: echte hikes ----------
function laadBron(file, hikeId, M) {
  const src = M.createRepo(new DatabaseSync(file, { readOnly: true }));
  const hike = src.getHike(hikeId);
  const fixes = src.listFixes({ hikeId }).filter((f) => f.teamId != null);
  const teamIds = [...new Set(fixes.map((f) => f.teamId))];
  return { hike, cps: src.listCheckpoints(hikeId), teams: teamIds.map((tid) => fixes.filter((f) => f.teamId === tid).sort((a, b) => a.ts - b.ts)
    .map((f) => ({ lat: f.lat, lon: f.lon, accuracy: f.accuracy, ts: f.ts, rcv: f.receivedAt ?? f.ts }))) };
}
function draaiBron(M, b, fixesPerTeam, settings) {
  return draaiHike(M, { route: b.hike.route, routeLengthM: b.hike.routeLengthM, cps: b.cps, settings: { ...b.hike.settings, ...settings }, teams: fixesPerTeam.map((fixes) => ({ fixes })) });
}
function verslechter(b, model, seed) {
  const P = projector(Array.isArray(b.hike.route[0]) ? { lat: b.hike.route[0][0], lon: b.hike.route[0][1] } : b.hike.route[0]);
  return b.teams.map((fx, ti) => {
    const n = ruis(model, rng('B', b.hike.id, model, seed, ti));
    let last = null;
    return fx.map((f) => {
      const { e, a } = n(last == null ? 0 : (f.ts - last) / 1000); last = f.ts;
      const q = P.xy(f); const ll = P.ll({ x: q.x + e.x, y: q.y + e.y });
      return { ...f, lat: ll.lat, lon: ll.lon, accuracy: a };
    });
  });
}

// ---------- hoofdprogramma ----------
function arg(name, def) { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; }

async function main() {
  const seeds = Number(arg('seeds', 30)), seedsB = Number(arg('seeds-b', 10)), seedsC = Number(arg('seeds-c', 15));
  const delen = arg('deel', 'ABC'), db = arg('db'), tmp = arg('tmp', tmpdir());
  const md = [], json = { commit: null, seeds, seedsB, seedsC, A: {}, B: {}, C: {} };
  try { json.commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    if (execSync('git status --porcelain -- server', { cwd: ROOT }).toString().trim()) json.commit += ' + niet-gecommitte wijzigingen in server/'; } catch { /* geen git */ }
  const M = await laad();
  const D = await demo();
  const V = { uit: { patch: null, settings: { gpsAdaptief: false } }, aan: { patch: null, settings: { gpsAdaptief: true } } };
  const nW = Number(arg('workers', Math.max(1, availableParallelism() - 1)));
  const pool = maakPool(nW, tmp);
  const log = (s) => process.stderr.write(`${s}\n`);
  const t00 = performance.now();
  md.push(`# Vergelijking adaptief afstrepen (commit ${json.commit}, ${new Date().toISOString().slice(0, 10)})`,
    `Demoroute Abcoude: ${Math.round(D.routeLengthM)} m, ${D.cps.length} checkpoints. Standaardinstellingen (DEFAULT_SETTINGS), alleen gpsAdaptief verschilt.`);

  if (delen.includes('A')) {
    md.push('\n## Deel A — synthetisch met grondwaarheid', `Seeds per pad × ruismodel: ${seeds}. Paden: ${Object.entries(PADEN).map(([k, v]) => `${k} = ${v}`).join('; ')}.`);
    const paar = {}; const G6 = { goed: { uit: leeg(), aan: leeg() }, slecht: { uit: leeg(), aan: leeg() } };
    const totaal = { uit: leeg(), aan: leeg() };
    const jobsA = [];
    for (const model of MODELLEN) for (const padNr of [1, 2, 3, 4, 5, 6]) for (let seed = 1; seed <= seeds; seed++) jobsA.push({ padNr, model, seed, varianten: V });
    const resA = await pool.alle(jobsA, (k) => log(`A ${k}/${jobsA.length} (${Math.round((performance.now() - t00) / 1000)} s)`));
    let ji = 0;
    for (const model of MODELLEN) {
      const rijen = [];
      for (const padNr of [1, 2, 3, 4, 5, 6]) {
        const agg = { uit: leeg(), aan: leeg() };
        const p = paar[`${model}/${padNr}`] = { teamRuns: 0, aanMeerTP: 0, aanMinderTP: 0, aanMeerFP: 0, aanMinderFP: 0, gelijkeHits: 0, verlorenCps: 0, extraFP: 0 };
        for (let seed = 1; seed <= seeds; seed++) {
          const r = resA[ji++];
          r.uit.forEach((mu, i) => {
            const ma = r.aan[i];
            voegToe(agg.uit, mu); voegToe(agg.aan, ma); voegToe(totaal.uit, mu); voegToe(totaal.aan, ma);
            if (model === 'G6') { const g = i === 0 ? G6.slecht : G6.goed; voegToe(g.uit, mu); voegToe(g.aan, ma); }
            p.teamRuns++;
            if (ma.TP > mu.TP) p.aanMeerTP++; if (ma.TP < mu.TP) p.aanMinderTP++;
            if (ma.FP > mu.FP) p.aanMeerFP++; if (ma.FP < mu.FP) p.aanMinderFP++;
            if (JSON.stringify(ma.hits) === JSON.stringify(mu.hits)) p.gelijkeHits++;
            const ha = new Set(ma.hits); p.verlorenCps += mu.hits.filter((s) => !ha.has(s)).length;
          });
        }
        json.A[`${model}/${padNr}`] = { uit: samenvat(agg.uit), aan: samenvat(agg.aan), paar: p };
        rijen.push([padNr, 'uit', samenvat(agg.uit)], [padNr, 'aan', samenvat(agg.aan)]);
      }
      md.push(`\n### ${model}: ${RUIS[model]}`, tabelA(rijen));
    }
    json.A.totaal = { uit: samenvat(totaal.uit), aan: samenvat(totaal.aan) };
    md.push('\n### Alle paden en ruismodellen samen', tabelA([['alle', 'uit', json.A.totaal.uit], ['alle', 'aan', json.A.totaal.aan]]));
    json.A.G6 = { goed: { uit: samenvat(G6.goed.uit), aan: samenvat(G6.goed.aan) }, slecht: { uit: samenvat(G6.slecht.uit), aan: samenvat(G6.slecht.aan) } };
    md.push('\n### G6: goede telefoons vs de slechte telefoon (eerlijkheid)', tabelA([['goed (G0)', 'uit', json.A.G6.goed.uit], ['goed (G0)', 'aan', json.A.G6.goed.aan],
      ['slecht (G2)', 'uit', json.A.G6.slecht.uit], ['slecht (G2)', 'aan', json.A.G6.slecht.aan]]));
    md.push('\n### Per patrouille-run gepaard (zelfde pad en ruis)', '| model/pad | team-runs | identieke hits | aan meer TP | aan minder TP | aan meer FP | aan minder FP | cps alleen bij uit |\n|---|---|---|---|---|---|---|---|',
      ...Object.entries(paar).map(([k, p]) => `| ${k} | ${p.teamRuns} | ${p.gelijkeHits} | ${p.aanMeerTP} | ${p.aanMinderTP} | ${p.aanMeerFP} | ${p.aanMinderFP} | ${p.verlorenCps} |`));
  }

  if (delen.includes('B') && db) {
    md.push('\n## Deel B — echte hikes (kopie, alleen-lezen; geen namen of coördinaten)');
    const { DatabaseSync: DS } = await import('node:sqlite');
    const ids = new DS(db, { readOnly: true }).prepare("SELECT id FROM hikes WHERE status = 'finished' ORDER BY id").all().map((r) => r.id);
    for (const hid of ids) {
      const b = laadBron(db, hid, M);
      const uit = draaiBron(M, b, b.teams, { gpsAdaptief: false }), aan = draaiBron(M, b, b.teams, { gpsAdaptief: true });
      const rij = []; const verschil = [];
      uit.forEach((u, i) => {
        const a = aan[i];
        const mu = new Map(u.hits.map((h) => [h.seq, h.at])), ma = new Map(a.hits.map((h) => [h.seq, h.at]));
        const dt = [...mu].filter(([s]) => ma.has(s)).map(([s, t]) => (ma.get(s) - t) / 1000);
        const alleenUit = [...mu.keys()].filter((s) => !ma.has(s)), alleenAan = [...ma.keys()].filter((s) => !mu.has(s));
        const acc = b.teams[i].map((f) => f.accuracy);
        // Per verschil: kleinste afstand van een fix (≤ maxAccuracyM) tot het checkpoint en de accuracy van die fix.
        const P = projector(Array.isArray(b.hike.route[0]) ? { lat: b.hike.route[0][0], lon: b.hike.route[0][1] } : b.hike.route[0]);
        for (const [soort, lijst] of [['alleen uit', alleenUit], ['alleen aan', alleenAan]]) {
          for (const s of lijst) {
            const c = b.cps.find((x) => x.seq === s); let best = null;
            for (const f of b.teams[i]) { if (f.accuracy > 50) continue; const d = afst(P.xy(f), P.xy(c)); if (!best || d < best.d) best = { d, a: f.accuracy }; }
            verschil.push(`team ${i + 1}: cp ${s + 1} ${soort}; dichtstbijzijnde fix ${nl(best?.d)} m (accuracy ${nl(best?.a)} m)`);
          }
        }
        rij.push(`| ${i + 1} | ${b.teams[i].length} | ${nl(pct(acc, 0.5))} / ${nl(pct(acc, 0.9))} | ${u.hits.length} | ${a.hits.length} | ${alleenUit.length} | ${alleenAan.length} | ${nl(pct(dt, 0.5))} / ${nl(Math.min(...dt, Infinity) === Infinity ? null : Math.min(...dt))} / ${nl(dt.length ? Math.max(...dt) : null)} | ${u.alerts.filter((x) => x.kind === 'off_route').length} / ${a.alerts.filter((x) => x.kind === 'off_route').length} | ${u.alerts.filter((x) => x.kind === 'no_checkpoint').length} / ${a.alerts.filter((x) => x.kind === 'no_checkpoint').length} | ${u.clock.map((e) => e.type).join(',')} / ${a.clock.map((e) => e.type).join(',')} | ${u.clock.length === a.clock.length && u.clock.every((e, k) => e.at === a.clock[k].at) ? 'ja' : 'nee'} |`);
      });
      md.push(`\n### Hike ${hid} (${b.cps.length} checkpoints, ${b.teams.length} patrouille(s))`,
        '| team | fixes | accuracy med / p90 (m) | hits uit | hits aan | alleen uit | alleen aan | Δ afstreeptijd aan−uit med / min / max (s) | van de route uit / aan | geen-cp uit / aan | klok uit / aan | kloktijden gelijk |\n|---|---|---|---|---|---|---|---|---|---|---|---|', ...rij,
        verschil.length ? `\nVerschillen:\n${verschil.map((v) => `- ${v}`).join('\n')}` : '\nGeen verschillen in afgestreepte checkpoints.');
      // verslechterde sporen
      const refHits = uit.map((u) => new Set(u.hits.map((h) => h.seq)));
      const rijen = [];
      for (const model of ['G1', 'G2', 'G3', 'G4', 'G5']) {
        const agg = { uit: { TP: 0, FN: 0, FP: 0, n: 0, off: 0, cp: 0 }, aan: { TP: 0, FN: 0, FP: 0, n: 0, off: 0, cp: 0 } };
        for (let seed = 1; seed <= seedsB; seed++) {
          const fx = verslechter(b, model, seed);
          for (const stand of ['uit', 'aan']) {
            const res = draaiBron(M, b, fx, { gpsAdaptief: stand === 'aan' });
            res.forEach((r, i) => {
              const h = new Set(r.hits.map((x) => x.seq)), g = agg[stand]; g.n++;
              for (const c of b.cps) { const ref = refHits[i].has(c.seq), got = h.has(c.seq); if (ref && got) g.TP++; else if (ref) g.FN++; else if (got) g.FP++; }
              g.off += r.alerts.filter((x) => x.kind === 'off_route').length; g.cp += r.alerts.filter((x) => x.kind === 'no_checkpoint').length;
            });
          }
        }
        json.B[`${hid}/${model}`] = agg;
        for (const stand of ['uit', 'aan']) { const g = agg[stand]; rijen.push(`| ${model} | ${stand} | ${g.n} | ${pc(g.FN, g.TP + g.FN)} (${g.FN}) | ${g.FP} | ${nl(g.off / g.n)} | ${nl(g.cp / g.n)} |`); }
        log(`B hike ${hid} ${model} klaar`);
      }
      md.push(`\nHike ${hid} verslechterd (${seedsB} seeds per model; referentie = origineel spoor met uit):`,
        '| model | stand | team-runs | gemist t.o.v. referentie | extra hits (niet in referentie) | van de route per run | geen-cp per run |\n|---|---|---|---|---|---|---|', ...rijen);
    }
  }

  if (delen.includes('C')) {
    // Varianten ±50 % rond de constanten zoals ze nu in server/logic/adaptief.js staan (gelezen, niet aangenomen).
    const B = basisConstanten();
    const VAR = { basis: {}, [`aRef ${nl(B.aRef / 2, 1)}`]: { aRef: B.aRef / 2 }, [`aRef ${nl(B.aRef * 1.5, 1)}`]: { aRef: B.aRef * 1.5 },
      [`k ${nl(B.k / 2, 2)}`]: { k: B.k / 2 }, [`k ${nl(B.k * 1.5, 2)}`]: { k: B.k * 1.5 },
      [`rMax ${nl(B.rMax * 0.67, 1)}`]: { rMax: B.rMax * 0.67 }, [`rMax ${nl(B.rMax * 1.5, 1)}`]: { rMax: B.rMax * 1.5 },
      'match max 2·tol (geen adaptieve match)': { mMax: 2 }, [`match max ${nl(B.mMax * 1.5, 1)}·tol`]: { mMax: B.mMax * 1.5 } };
    json.C.basisConstanten = B;
    const vs = { uit: V.uit };
    for (const [naam, patch] of Object.entries(VAR)) vs[naam] = { patch: Object.keys(patch).length ? patch : null, settings: { gpsAdaptief: true } };
    for (const patch of Object.values(VAR)) if (Object.keys(patch).length) await laad(patch, tmp); // patches vooraf controleren
    md.push('\n## Deel C — gevoeligheid (alleen aan, varianten van de constanten)', `Deelset: G1, G2, G4, G6 × paden 1–3, ${seedsC} seeds. Basis (uit adaptief.js): aRef ${B.aRef}, k ${B.k}, rMax ${B.rMax}, match max ${B.mMax}·tol. rMax-varianten negeren een eventuele 2·radiusM-grens.`);
    const agg = Object.fromEntries(Object.keys(vs).map((k) => [k, leeg()]));
    const jobsC = [];
    for (const model of ['G1', 'G2', 'G4', 'G6']) for (const padNr of [1, 2, 3]) for (let seed = 1; seed <= seedsC; seed++) jobsC.push({ padNr, model, seed, varianten: vs });
    for (const r of await pool.alle(jobsC, (k) => log(`C ${k}/${jobsC.length}`))) for (const k of Object.keys(vs)) r[k].forEach((m) => voegToe(agg[k], m));
    json.C = Object.fromEntries(Object.entries(agg).map(([k, a]) => [k, samenvat(a)]));
    md.push(tabelA(Object.entries(json.C).map(([k, s]) => ['1–3', k, s])));
  }
  await pool.stop();
  md.push(`\nRekentijd totaal: ${Math.round((performance.now() - t00) / 1000)} s.`);
  const tekst = md.join('\n');
  if (arg('md')) writeFileSync(arg('md'), tekst); else console.log(tekst);
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify(json, null, 1));
}

/** Werkers (worker_threads): elke job = één runA. Uitkomst in de volgorde van de jobs, dus deterministisch. */
function maakPool(n, tmp) {
  const ws = Array.from({ length: n }, () => new Worker(new URL(import.meta.url), { workerData: { vergelijkWerker: true, tmp } }));
  return {
    alle: (jobs, voortgang) => new Promise((ok, fout) => {
      const res = new Array(jobs.length); let volgende = 0, klaar = 0;
      const geef = (w) => { if (volgende < jobs.length) { const i = volgende++; w.postMessage({ i, job: jobs[i] }); } };
      if (!jobs.length) return ok(res);
      for (const w of ws) {
        w.removeAllListeners('message'); w.removeAllListeners('error');
        w.on('message', ({ i, r, err }) => {
          if (err) return fout(new Error(err));
          res[i] = r; klaar++;
          if (klaar % 50 === 0) voortgang?.(klaar);
          if (klaar === jobs.length) ok(res); else geef(w);
        });
        w.on('error', fout);
        geef(w);
      }
    }),
    stop: () => Promise.all(ws.map((w) => w.terminate())),
  };
}

if (!isMainThread && workerData?.vergelijkWerker) {
  parentPort.on('message', async ({ i, job }) => {
    try {
      const D = await demo();
      parentPort.postMessage({ i, r: await runA(D, job.padNr, job.model, job.seed, job.varianten, workerData.tmp) });
    } catch (e) { parentPort.postMessage({ i, err: e.stack ?? String(e) }); }
  });
} else if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => opruimen(arg('tmp', tmpdir())));
}
