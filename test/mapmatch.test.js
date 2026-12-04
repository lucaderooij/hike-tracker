// Uitbreiding Taak 16: grondwaarheidstests voor de map-matching op de demoroute Abcoude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchTrack, smoothFixes } from '../server/geo/mapmatch.js';
import { cleanFixes } from '../server/logic/distance.js';
import { buildWalkGraph } from '../server/services/walkGraph.js';
import { shortestPath } from '../server/geo/shortestPath.js';
import { parseGpx } from '../server/geo/gpx.js';
import { haversineM } from '../server/geo/geo.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const graph = buildWalkGraph(JSON.parse(fx('demo-overpass.json')));
const route = parseGpx(fx('demo-route.gpx')).points.map((p) => [p.lat, p.lon]);
const ll = (q) => ({ lat: q[0], lon: q[1] });
const lenOf = (line) => line.reduce((t, q, i) => t + (i ? haversineM(ll(line[i - 1]), ll(q)) : 0), 0);
const ROUTE_M = lenOf(route);

// Deterministische ruis (mulberry32 + Box-Muller), zoals test/distance.test.js.
function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return (sigma) => sigma * Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}
const M_LAT = 111_195;
const T0 = 1_700_000_000_000;
const SPEED = 0.9, EVERY_S = 3;

/**
 * Loopt langs `line` met 0,9 m/s, een fix elke 3 s. Ruis σ (m) per as: wit (rho 0) of AR(1) met correlatie rho.
 * `stops`: [{ atM, s }] — zoveel seconden stilstaan na atM meter. `gaps`: [{ atM, s }] — zoveel seconden geen fixes.
 */
function walk(line, { sigma = 0, rho = 0, seed = 1, stops = [], gaps = [], acc = 5, speed = SPEED } = {}) {
  const n = rng(seed), ns = rng(seed + 1000), k = Math.cos((line[0][0] * Math.PI) / 180) * M_LAT;
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineM(ll(line[i - 1]), ll(line[i])));
  const posAt = (m) => {
    let i = 1; while (i < line.length - 1 && cum[i] < m) i++;
    const f = cum[i] === cum[i - 1] ? 0 : Math.min(1, Math.max(0, (m - cum[i - 1]) / (cum[i] - cum[i - 1])));
    return [line[i - 1][0] + f * (line[i][0] - line[i - 1][0]), line[i - 1][1] + f * (line[i][1] - line[i - 1][1])];
  };
  const fixes = []; let ex = 0, ey = 0, m = 0, t = 0;
  const innov = Math.sqrt(1 - rho * rho);
  const stopsLeft = [...stops].sort((a, b) => a.atM - b.atM), gapsLeft = [...gaps].sort((a, b) => a.atM - b.atM);
  let stillUntil = -1, gapUntil = -1;
  while (m < cum.at(-1)) {
    if (stopsLeft.length && m >= stopsLeft[0].atM && t > stillUntil) stillUntil = t + stopsLeft.shift().s;
    if (gapsLeft.length && m >= gapsLeft[0].atM) gapUntil = t + gapsLeft.shift().s;
    // Stilstaan krijgt een eigen ruisbron, zodat het lopen dezelfde ruis houdt als zonder stilstaan.
    const nn = t <= stillUntil && t > 0 ? ns : n;
    ex = rho * ex + innov * nn(sigma); ey = rho * ey + innov * nn(sigma);
    if (t > gapUntil) { const [la, lo] = posAt(m); fixes.push({ lat: la + ey / M_LAT, lon: lo + ex / k, ts: T0 + t * 1000, accuracy: acc }); }
    t += EVERY_S;
    if (t > stillUntil) m += speed * EVERY_S;
  }
  const [la, lo] = line.at(-1); fixes.push({ lat: la, lon: lo, ts: T0 + t * 1000, accuracy: acc });
  return fixes;
}
const within = (d, ref, frac, msg) => assert.ok(Math.abs(d - ref) <= frac * ref, `${msg}: ${Math.round(d)} m vs ${Math.round(ref)} m (${(100 * (d / ref - 1)).toFixed(1)} %)`);

test('demoroute zonder ruis → ±2 % van de routelengte', () => {
  const r = matchTrack(graph, walk(route));
  within(r.distanceM, ROUTE_M, 0.02, 'σ 0');
  assert.equal(r.stats.noCandidate, 0);
});

test('demoroute met witte ruis σ 5 m → ±3 % (plan-DoD)', () => {
  for (const seed of [1, 2, 3]) within(matchTrack(graph, walk(route, { sigma: 5, seed })).distanceM, ROUTE_M, 0.03, `seed ${seed}`);
});

test('demoroute met AR(1)-ruis (ρ 0,9): σ 5 → ±3 %, σ 8 → ±5 %', () => {
  for (const seed of [1, 2, 3]) {
    within(matchTrack(graph, walk(route, { sigma: 5, rho: 0.9, seed })).distanceM, ROUTE_M, 0.03, `σ 5 seed ${seed}`);
    within(matchTrack(graph, walk(route, { sigma: 8, rho: 0.9, seed, acc: 10 })).distanceM, ROUTE_M, 0.05, `σ 8 seed ${seed}`);
  }
});

/** Route met een echte heen-en-weer van `depth` m langs een bestaande zijstraat (niet op de route). */
function outAndBack(depth) {
  const onRoute = new Set(route.map((q) => q.join(',')));
  const idx = new Map(graph.nodes.map((q, i) => [q.join(','), i]));
  const adj = graph.nodes.map(() => []);
  for (const [a, b, len] of graph.edges) { adj[a].push([b, len]); adj[b].push([a, len]); }
  // Zoek halverwege de route een routeknoop met een zijtak die ≥ depth m loopt zonder de route te raken.
  for (let i = Math.floor(route.length / 3); i < route.length - 1; i++) {
    const u = idx.get(route[i].join(','));
    for (const [v0] of adj[u]) {
      if (onRoute.has(graph.nodes[v0].join(','))) continue;
      const side = [graph.nodes[u]]; let prev = u, cur = v0, L = 0, ok = true;
      while (L < depth) {
        const seg = haversineM(ll(graph.nodes[prev]), ll(graph.nodes[cur]));
        if (L + seg >= depth) { const f = (depth - L) / seg, A = graph.nodes[prev], B = graph.nodes[cur];
          side.push([A[0] + f * (B[0] - A[0]), A[1] + f * (B[1] - A[1])]); L = depth; break; }
        L += seg; side.push(graph.nodes[cur]);
        const next = adj[cur].map(([w]) => w).filter((w) => w !== prev);
        if (next.length !== 1 || onRoute.has(graph.nodes[next[0]].join(','))) { ok = false; break; }
        prev = cur; cur = next[0];
      }
      // Recht genoeg dat de punt niet binnen 30 m van de route ligt.
      if (!ok || route.some((q) => haversineM(ll(q), ll(side.at(-1))) < 30)) continue;
      return { line: [...route.slice(0, i + 1), ...side.slice(1), ...side.slice(0, -1).reverse(), ...route.slice(i + 1)], base: graph.nodes[u], side };
    }
  }
  throw new Error(`geen zijstraat van ${depth} m gevonden`);
}

/**
 * Lengte van het gematchte pad binnen R m van c. Lokaal meten: elders verschuift het uitdunnen door de extra fixes en
 * schommelt de totale afstand een paar tientallen meters (ook zonder heen-en-weer of stilstaan), wat het effect verbergt.
 */
const localLen = (path, c, R) => path.reduce((t, q, i) => {
  if (!i) return t;
  const mid = { lat: (q[0] + path[i - 1][0]) / 2, lon: (q[1] + path[i - 1][1]) / 2 };
  return haversineM(mid, c) <= R ? t + haversineM(ll(path[i - 1]), ll(q)) : t;
}, 0);

const bases = new Map();
const basePath = (seed) => { if (!bases.has(seed)) bases.set(seed, matchTrack(graph, walk(route, { sigma: 5, seed })).path); return bases.get(seed); };

/** Meters van `path` óp de zijstraat: segmenten met het midden ≤ 8 m van de zijstraat en > 8 m van de route. */
function distM(p, poly) { // afstand (m) van p tot een lijn [[lat, lon], …]
  const k = Math.cos((p.lat * Math.PI) / 180) * M_LAT; let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const [ay, ax] = [poly[i - 1][0] * M_LAT, poly[i - 1][1] * k], bx = poly[i][1] * k - ax, by = poly[i][0] * M_LAT - ay;
    const px = p.lon * k - ax, py = p.lat * M_LAT - ay, L2 = bx * bx + by * by, t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - t * bx, py - t * by));
  }
  return best;
}
const onSpur = (path, side) => path.reduce((t, q, i) => {
  if (!i) return t;
  const mid = { lat: (q[0] + path[i - 1][0]) / 2, lon: (q[1] + path[i - 1][1]) / 2 };
  return distM(mid, side) <= 8 && distM(mid, route) > 8 ? t + haversineM(ll(path[i - 1]), ll(q)) : t;
}, 0);

// Lat: per geval (diepte 50/100 m × witte/AR-ruis σ 5, 20 seeds) telt in ≥ 95 % van de seeds ≥ 90 % van de echte
// heen-en-weer (gemeten óp de zijstraat, t.o.v. dezelfde maat op het werkelijk gelopen spoor) en nooit < 75 %.
test('echte heen-en-weer van 50 m en 100 m diep blijft staan (≥ 90 % in ≥ 95 % van de seeds, nooit < 75 %)', () => {
  for (const depth of [50, 100]) {
    const { line, side } = outAndBack(depth), truth = onSpur(line, side);
    for (const rho of [0, 0.9]) {
      const ratios = [];
      for (let seed = 1; seed <= 20; seed++) ratios.push(onSpur(matchTrack(graph, walk(line, { sigma: 5, rho, seed })).path, side) / truth);
      const low = ratios.filter((r) => r < 0.9).length, min = Math.min(...ratios);
      assert.ok(low <= 1 && min >= 0.75, `diepte ${depth}, ρ ${rho}: ${low}/20 onder 90 %, min ${(100 * min).toFixed(0)} %`);
    }
  }
});

test('3–5 min stilstaan bij een checkpoint (σ 5) voegt ≤ 20 m toe', () => {
  const cum = [0]; for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + haversineM(ll(route[i - 1]), ll(route[i])));
  for (const atM of [2000, 5000]) {
    const c = ll(route[cum.findIndex((m) => m >= atM)]);
    for (const seed of [1, 2, 3, 4, 5]) for (const s of [180, 300]) {
      const a = localLen(basePath(seed), c, 100);
      const b = localLen(matchTrack(graph, walk(route, { sigma: 5, seed, stops: [{ atM, s }] })).path, c, 100);
      assert.ok(b - a <= 20, `${atM} m, seed ${seed}, ${s} s: +${Math.round(b - a)} m`);
    }
  }
});

test('langzaam lopen (0,6 en 0,8 m/s) met gemelde accuracy 20 en 25 (AR σ 5) → ±5 % (stilstand hangt niet af van accuracy)', () => {
  for (const speed of [0.6, 0.8]) for (const acc of [20, 25]) for (const seed of [1, 2, 3]) {
    const d = matchTrack(graph, walk(route, { sigma: 5, rho: 0.9, seed, acc, speed })).distanceM;
    within(d, ROUTE_M, 0.05, `${speed} m/s, acc ${acc}, seed ${seed}`);
  }
});

// Lat (DECISIONS, review 2): AR-ruis σ 8 is traag (ρ 0,9) en ligt soms > 12 m RMS van zijn zwaartepunt, waardoor een
// stilstand deels als lopen telt (vaste grens; een accuracy-geschaalde grens maakte langzaam lopen tot stilstand).
// Gemeten over 20 seeds × 2 plekken: 35/40 ≤ 8 m, uitschieters 46–85 m. Lat: ≥ 85 % ≤ 20 m, nooit > 100 m.
test('5 min stilstaan met AR-ruis σ 8 (accuracy 10): ≥ 85 % van de gevallen ≤ 20 m extra, nooit > 100 m', () => {
  const cum = [0]; for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + haversineM(ll(route[i - 1]), ll(route[i])));
  const extra = [];
  for (const atM of [2000, 5000]) {
    const c = ll(route[cum.findIndex((m) => m >= atM)]);
    for (let seed = 1; seed <= 10; seed++) {
      const o = { sigma: 8, rho: 0.9, seed, acc: 10 };
      const a = localLen(matchTrack(graph, walk(route, o)).path, c, 100);
      const b = localLen(matchTrack(graph, walk(route, { ...o, stops: [{ atM, s: 300 }] })).path, c, 100);
      extra.push(Math.round(b - a));
    }
  }
  assert.ok(extra.filter((x) => x > 20).length <= 0.15 * extra.length && Math.max(...extra) <= 100, extra.join(' '));
});

test('GPS-gat van 2 min → kortste pad over het netwerk, geen rechte lijn', () => {
  // Gat in een stuk met bochten: kies het gat waar de route het meest van de rechte lijn afwijkt.
  const cum = [0]; for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + haversineM(ll(route[i - 1]), ll(route[i])));
  const at = (m) => ll(route[cum.findIndex((c) => c >= m)]);
  let atM = 0, best = 0;
  for (let m = 500; m < ROUTE_M - 500; m += 50) {
    const chord = haversineM(at(m), at(m + 108)); // geen keerpunt in de route: hemelsbreed ≥ 40 m
    if (chord >= 40 && 108 - chord > best) { best = 108 - chord; atM = m; }
  }
  assert.ok(best > 30, `bochtig stuk: ${best}`);
  const fixes = walk(route, { sigma: 3, seed: 7, gaps: [{ atM, s: 120 }] });
  const i = fixes.findIndex((f, j) => j && f.ts - fixes[j - 1].ts > 60_000);
  assert.ok(i > 0);
  const a = fixes[i - 1], b = fixes[i];
  const r = matchTrack(graph, fixes);
  assert.equal(r.stats.bridges, 1);
  within(r.distanceM, ROUTE_M, 0.03, 'met gat');
  // Het overbrugde stuk ligt op netwerkknopen en is ≈ de netwerkafstand.
  const nodes = new Set(graph.nodes.map((q) => q.join(',')));
  const bridge = r.bridges[0];
  assert.ok(bridge.length >= 3);
  assert.ok(bridge.slice(1, -1).every((q) => nodes.has(q.join(','))), 'brug volgt netwerkknopen');
  const sp = shortestPath(graph, a, b);
  assert.ok(Math.abs(lenOf(bridge) - sp.distanceM) <= 0.1 * sp.distanceM + 10, `brug ${Math.round(lenOf(bridge))} m, netwerk ${Math.round(sp.distanceM)} m`);
  // Elk punt van de brug ligt dicht bij de route (die over de weg loopt), niet op de rechte lijn erdoorheen.
  assert.ok(lenOf(bridge) > haversineM(a, b) + 20, `geen rechte lijn: ${Math.round(lenOf(bridge))} m vs hemelsbreed ${Math.round(haversineM(a, b))} m`);
});

test('path loopt over het netwerk; geen fixes of geen graaf → afstand 0 / null', () => {
  const r = matchTrack(graph, walk(route.slice(0, 80), { sigma: 3 }));
  assert.ok(r.path.length > 10);
  assert.equal(matchTrack(graph, []).distanceM, 0);
  assert.equal(matchTrack(null, walk(route.slice(0, 80))), null);
  assert.equal(matchTrack({ nodes: [], edges: [] }, walk(route.slice(0, 80))), null);
});

test('rekentijd: 1500 fixes < 200 ms', () => {
  const fixes = walk(route, { sigma: 5, rho: 0.9 }).slice(0, 1500);
  matchTrack(graph, fixes);
  const t0 = performance.now();
  matchTrack(graph, fixes);
  const ms = performance.now() - t0;
  assert.ok(ms < 200, `${Math.round(ms)} ms`);
});

test('stilstaan vóór en na een GPS-gat van 6 min wordt niet samengevoegd (pad komt langs de stop na het gat)', () => {
  // 2 min stilstaan, dan 6 min geen fixes (≈ 300 m verder), dan weer 2 min stilstaan en verder lopen.
  const cum = [0]; for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + haversineM(ll(route[i - 1]), ll(route[i])));
  const fixes = walk(route, { sigma: 5, seed: 3, stops: [{ atM: 2000, s: 120 }, { atM: 2326, s: 120 }], gaps: [{ atM: 2001, s: 360 }] });
  const after = ll(route[cum.findIndex((m) => m >= 2330)]);
  assert.ok(fixes.some((f) => haversineM(f, after) < 20), 'opzet: fixes bij de tweede stop');
  const gapEnd = fixes.findIndex((f, j) => j && f.ts - fixes[j - 1].ts > 60_000);
  const sm = smoothFixes(cleanFixes(fixes)).filter((p) => p.ts >= fixes[gapEnd].ts && p.ts < fixes[gapEnd].ts + 100_000);
  const worst = Math.max(...sm.map((p) => haversineM(p, after)));
  assert.ok(worst <= 15, `gedempte stop na het gat ligt ${Math.round(worst)} m van de echte plek`);
});
