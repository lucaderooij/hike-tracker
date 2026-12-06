// Uitbreiding Taak 14: gelopen afstand uit GPS-fixes (pure logica).
import { haversineM } from '../geo/geo.js';
import { clockState } from './clock.js';

const ACCURACY_CAP_M = 25;
const MIN_STEP_M = 5;
const MAX_SPEED_MPS = 6;
const STILL_MS = 20_000; // dempvenster bij stilstaan (±)
const CHECK_MS = 40_000; // venster voor de stilstandtoets (±): lang genoeg dat een bocht geen stilstand lijkt
const MOVING_MS = 12_000; // mediaanvenster tijdens lopen (±)
const STILL_MPS = 0.5; // daaronder stilstaan; echte looptempo's hike 2 (mediaan): Blauw 0,83, Rood 1,00, Groen 0,78 m/s
const DP_TOL_M = 3; // Douglas–Peucker: tussenpunten tellen pas als ze verder dan dit van de koorde liggen (ruis)
const REANCHOR_N = 3; // zoveel onderling consistente geweigerde fixes vervangen het anker
const MAX_POP = 2; // hoogstens zoveel bewaarde punten worden bij herankeren als uitschieter verworpen

const usable = (maxAcc) => (f) => typeof f.accuracy === 'number' && f.accuracy <= maxAcc;
const fast = (a, b) => b.ts <= a.ts || haversineM(a, b) / ((b.ts - a.ts) / 1000) > MAX_SPEED_MPS;

/**
 * Sprongen (> 6 m/s) eruit. Komen ≥ 3 onderling consistente fixes na elkaar niet langs het anker, dan was het
 * anker (of hooguit 2 punten ervoor) de uitschieter: die vervallen. Lukt aansluiten dan nog niet, dan gaan de
 * weggehaalde punten terug en begint een nieuw stuk (seg) zonder afstand ertussen; een losse uitschieter als eerste
 * fix blijft zo als eigen stuk van één punt staan en telt niet mee.
 */
export function dropJumps(fixes) {
  const kept = [];
  let rej = [], seg = 0;
  const consistent = (xs) => xs.every((x, i) => i === 0 || !fast(xs[i - 1], x));
  for (const f of fixes) {
    const p = kept.at(-1);
    if (!p || !fast(p, f)) { kept.push({ ...f, seg: p ? p.seg : seg }); rej = []; continue; }
    rej.push(f);
    if (!consistent(rej)) rej = [f];
    if (rej.length < REANCHOR_N) continue;
    const popped = [];
    while (popped.length < MAX_POP && kept.length && fast(kept.at(-1), rej[0])) popped.push(kept.pop());
    const q = kept.at(-1);
    let s;
    if (q && !fast(q, rej[0])) s = q.seg; // aangesloten: de weggehaalde uitschieter(s) vervallen
    else { kept.push(...popped.reverse()); s = ++seg; } // niet aan te sluiten: punten terug, nieuw stuk zonder afstand ertussen
    for (const r of rej) kept.push({ ...r, seg: s });
    rej = [];
  }
  return kept;
}

/**
 * Gelopen afstand in hele meters. Alleen fixes met accuracy ≤ min(maxAccuracyM, 25) binnen [fromTs, toTs]; sprongen
 * eruit (dropJumps). Ruis dempen per fix, afhankelijk van beweging: verschuift het gemiddelde van de ±40 s ervoor/erna
 * minder dan 0,5 m/s, dan stilstaan → gemiddelde over ±20 s; anders lopen → mediaan per coördinaat over ±12 s
 * (spaart bochten). Een stap telt vanaf max(5 m, gemiddelde drempel) van het laatst getelde punt en ≤ 6 m/s; drempel
 * bij stilstaan de ruwe accuracy (het gemiddelde drijft nog), tijdens lopen accuracy / √n. De stap telt langs de
 * tussenliggende gedempte punten die Douglas–Peucker (3 m) overhoudt (bochten wel, ruis niet). Gaten tellen als rechte lijn.
 */
export function walkedDistanceM(fixes, opts = {}) {
  let last = null, between = [], total = 0;
  for (const f of denoise(fixes, opts)) {
    if (!last || f.seg !== last.seg) { last = f; between = []; continue; }
    const d = haversineM(last, f);
    if (d / Math.max(0.001, (f.ts - last.ts) / 1000) > MAX_SPEED_MPS) continue;
    if (d < Math.max(MIN_STEP_M, (last.acc + f.acc) / 2)) { between.push(f); continue; }
    // Stilstaan: alleen de rechte afstand (drift van het gemiddelde is geen bocht).
    total += last.still || f.still ? d : pathLengthM(simplify([last, ...between, f], DP_TOL_M)); last = f; between = [];
  }
  return Math.round(total);
}

/** Bruikbare fixes (accuracy ≤ min(maxAccuracyM, 25)), op tijd gesorteerd, sprongen eruit (met stuknummer `seg`). */
export function cleanFixes(fixes, maxAccuracyM = Infinity) {
  const maxAcc = Math.min(maxAccuracyM ?? Infinity, ACCURACY_CAP_M);
  return dropJumps([...fixes].filter(usable(maxAcc)).sort((a, b) => a.ts - b.ts));
}

/**
 * Gedempte punten (zie walkedDistanceM): { lat, lon, ts, seg, acc, still } per bruikbare fix binnen [fromTs, toTs],
 * na het verwijderen van sprongen. Ook gebruikt door de map-matching (Uitbreiding Taak 16).
 */
export function denoise(fixes, { maxAccuracyM = Infinity, fromTs = -Infinity, toTs = Infinity } = {}) {
  const good = cleanFixes(fixes, maxAccuracyM);
  // Fixes rond good[i] binnen [t+from, t+to], alleen binnen hetzelfde stuk.
  const around = (i, from, to) => {
    const f = good[i];
    let lo = i, hi = i;
    while (lo > 0 && good[lo - 1].seg === f.seg && good[lo - 1].ts >= f.ts + from) lo--;
    while (hi < good.length - 1 && good[hi + 1].seg === f.seg && good[hi + 1].ts <= f.ts + to) hi++;
    return good.slice(lo, hi + 1);
  };
  const avg = (xs, k) => xs.reduce((t, x) => t + x[k], 0) / xs.length;
  const med = (xs) => { xs.sort((p, q) => p - q); const m = xs.length >> 1; return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; };
  const pts = [];
  good.forEach((f, i) => {
    if (f.ts < fromTs || f.ts > toTs) return;
    const before = around(i, -CHECK_MS, 0), after = around(i, 0, CHECK_MS);
    const dt = (avg(after, 'ts') - avg(before, 'ts')) / 1000;
    const still = dt > 0 && haversineM({ lat: avg(before, 'lat'), lon: avg(before, 'lon') },
      { lat: avg(after, 'lat'), lon: avg(after, 'lon') }) / dt < STILL_MPS;
    const w = still ? around(i, -STILL_MS, STILL_MS) : around(i, -MOVING_MS, MOVING_MS);
    const p = still ? { lat: avg(w, 'lat'), lon: avg(w, 'lon') } : { lat: med(w.map((x) => x.lat)), lon: med(w.map((x) => x.lon)) };
    pts.push({ ...p, ts: f.ts, seg: f.seg, acc: still ? f.accuracy : f.accuracy / Math.sqrt(w.length), still });
  });
  return pts;
}

const pathLengthM = (ps) => ps.reduce((t, p, i) => t + (i ? haversineM(ps[i - 1], p) : 0), 0);

/** Afstand (m) van p tot het lijnstuk a–b, lokaal vlak benaderd. */
function segDistM(p, a, b) {
  const k = Math.cos((a.lat * Math.PI) / 180), M = 111_195;
  const bx = (b.lon - a.lon) * k * M, by = (b.lat - a.lat) * M, px = (p.lon - a.lon) * k * M, py = (p.lat - a.lat) * M;
  const L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

/** Douglas–Peucker: houdt alleen punten over die verder dan tol van de vereenvoudigde lijn liggen. */
function simplify(ps, tol) {
  if (ps.length <= 2) return ps;
  let iMax = 0, dMax = 0;
  for (let i = 1; i < ps.length - 1; i++) { const d = segDistM(ps[i], ps[0], ps.at(-1)); if (d > dMax) { dMax = d; iMax = i; } }
  if (dMax <= tol) return [ps[0], ps.at(-1)];
  return [...simplify(ps.slice(0, iMax + 1), tol).slice(0, -1), ...simplify(ps.slice(iMax), tol)];
}

/**
 * Afstand van een team binnen [klokstart, klokstop ?? nu]; zonder klokstart alle fixes. Pauzes tellen mee.
 * Terugval: geen enkele bruikbare fix op of na de klokstart (klok achteraf gezet, venster ligt helemaal ná het spoor) → alle fixes.
 */
export function teamDistanceM(fixes, clockEvents, settings, now) {
  return walkedDistanceM(fixes, teamWindow(fixes, clockEvents, settings, now));
}

/** Fixselectie van teamDistanceM als opties { maxAccuracyM, fromTs, toTs } (ook voor de map-matching, Taak 16). */
export function teamWindow(fixes, clockEvents, settings, now) {
  const c = clockState(clockEvents, now);
  const maxAccuracyM = settings?.maxAccuracyM;
  const fromTs = c.startedAt ?? -Infinity, toTs = c.status === 'finished' ? c.finishedAt : Infinity;
  const ok = fixes.filter(usable(Math.min(maxAccuracyM ?? Infinity, ACCURACY_CAP_M)));
  if (c.startedAt != null && ok.length && !ok.some((f) => f.ts >= c.startedAt)) return { maxAccuracyM };
  return { maxAccuracyM, fromTs, toTs };
}
