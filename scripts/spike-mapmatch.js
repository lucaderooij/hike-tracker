#!/usr/bin/env node
// Uitbreiding Taak 15 — SPIKE (wegwerp-prototype, geen productiecode): HMM-map-matching van teamsporen op het
// loopbare OSM-wegennet uit Taak 10 (walkGraph / hike_graph, privéterrein eruit, bbox + 1500 m).
//
// Gebruik (alleen op een EIGEN KOPIE van de productiedatabase; het wegennet wordt in die kopie opgeslagen):
//   node scripts/spike-mapmatch.js --db <kopie.db> --hike 2 --out <map buiten git> [--teams Blauw,Groen,Rode]
//
// Methode: fixes binnen het klokvenster (replay, zoals scripts/replay-hike.js) met accuracy ≤ min(maxAccuracyM, 25);
// uitdunnen tot ≥ 10 m uit elkaar; kandidaten = projecties op wegsegmenten binnen 30 m (max. 8, één per segment);
// Viterbi met emissie −½(d/σ)² (σ = 10 m) en overgang −|netwerkafstand − hemelsbreed|/β (β = 15 m); netwerkafstand met
// begrensde Dijkstra. Geen overgang mogelijk of > 200 m hemelsbreed (gat/sprong) → nieuwe keten; ketens worden verbonden
// met het kortste pad (server/geo/shortestPath.js). Uitvoer: tabel in de console + data.js (raw/matched/route) voor
// de visuele controle in <out>/index.html. Nooit uitvoer in git.
import { writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createWalkGraph } from '../server/services/walkGraph.js';
import { fetchOverpass as postOverpass } from '../server/geo/osm.js';
import { shortestPath } from '../server/geo/shortestPath.js';
import { haversineM } from '../server/geo/geo.js';
import { teamDistanceM, walkedDistanceM } from '../server/logic/distance.js';
import { replay } from './replay-hike.js';

const P = (k, d) => Number(process.env[`MM_${k}`] ?? d);
const SEARCH_M = P('SEARCH', 30), MAX_CAND = 8, SIGMA = P('SIGMA', 10), BETA = P('BETA', 15), MIN_GAP_M = P('GAP', 10), SPUR_M = P('SPUR', 30), BREAK_M = 200, CELL = 50, C_M = 50;
const M = 111_195;

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };

// ---------- graaf + ruimtelijke index ----------
function prepare(graph) {
  const lat0 = graph.nodes[0][0], k = Math.cos((lat0 * Math.PI) / 180);
  const xy = graph.nodes.map(([la, lo]) => [lo * k * M, la * M]);
  const adj = Array.from({ length: graph.nodes.length }, () => []);
  const grid = new Map();
  graph.edges.forEach(([a, b, len], e) => {
    adj[a].push(b, len); adj[b].push(a, len);
    const [x1, y1] = xy[a], [x2, y2] = xy[b];
    for (let cx = Math.floor(Math.min(x1, x2) / CELL); cx <= Math.floor(Math.max(x1, x2) / CELL); cx++)
      for (let cy = Math.floor(Math.min(y1, y2) / CELL); cy <= Math.floor(Math.max(y1, y2) / CELL); cy++) {
        const key = cx * 1e6 + cy; let c = grid.get(key); if (!c) grid.set(key, (c = [])); c.push(e);
      }
  });
  const toXY = (p) => [p.lon * k * M, p.lat * M];
  return { graph, xy, adj, grid, toXY };
}

function candidates(G, p) {
  const [px, py] = G.toXY(p), seen = new Set(), out = [];
  const r = Math.ceil(SEARCH_M / CELL);
  const cx0 = Math.floor(px / CELL), cy0 = Math.floor(py / CELL);
  for (let cx = cx0 - r; cx <= cx0 + r; cx++) for (let cy = cy0 - r; cy <= cy0 + r; cy++) {
    for (const e of G.grid.get(cx * 1e6 + cy) ?? []) {
      if (seen.has(e)) continue; seen.add(e);
      const [a, b, len] = G.graph.edges[e];
      const [ax, ay] = G.xy[a], [bx, by] = G.xy[b];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d <= SEARCH_M) out.push({ e, a, b, t, len, d });
    }
  }
  out.sort((x, y) => x.d - y.d);
  return out.slice(0, MAX_CAND);
}

const candPt = (G, c) => { const A = G.graph.nodes[c.a], B = G.graph.nodes[c.b]; return [A[0] + c.t * (B[0] - A[0]), A[1] + c.t * (B[1] - A[1])]; };

/** Begrensde Dijkstra vanaf kandidaat c; geeft dist/prev-maps. */
function dijkstra(G, c, limit) {
  const dist = new Map([[c.a, c.t * c.len], [c.b, (1 - c.t) * c.len]]), prev = new Map([[c.a, -1], [c.b, -1]]);
  const q = [[c.t * c.len, c.a], [(1 - c.t) * c.len, c.b]], done = new Set();
  while (q.length) {
    let bi = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[bi][0]) bi = i;
    const [du, u] = q[bi]; q[bi] = q[q.length - 1]; q.pop();
    if (done.has(u) || du > limit) continue; done.add(u);
    const a = G.adj[u];
    for (let i = 0; i < a.length; i += 2) {
      const v = a[i], nd = du + a[i + 1];
      if (nd <= limit && nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); q.push([nd, v]); }
    }
  }
  return { dist, prev };
}

function routeTo(G, from, D, to) {
  let best = Infinity, end = null;
  if (from.e === to.e) { best = Math.abs(from.t - to.t) * from.len; end = -1; }
  const ca = (D.dist.get(to.a) ?? Infinity) + to.t * to.len, cb = (D.dist.get(to.b) ?? Infinity) + (1 - to.t) * to.len;
  if (ca < best) { best = ca; end = to.a; }
  if (cb < best) { best = cb; end = to.b; }
  return { d: best, end };
}

function chainNodes(G, D, end) {
  const out = [];
  for (let u = end; u !== -1 && u !== undefined; u = D.prev.get(u)) out.push(G.graph.nodes[u]);
  return out.reverse();
}

/** HMM-matching. fixes = gefilterde fixes (ts-oplopend). Geeft { lines: [[lat,lon][]], distanceM, bridges: [[lat,lon][]] }. */
function mapMatch(G, fixes) {
  const pts = [];
  for (const f of fixes) if (!pts.length || haversineM(pts.at(-1), f) >= MIN_GAP_M) pts.push(f);
  const steps = pts.map((p) => ({ p, cands: candidates(G, p) })).filter((s) => s.cands.length);
  const chains = []; let cur = null;
  for (const s of steps) {
    const em = s.cands.map((c) => -0.5 * (c.d / SIGMA) ** 2);
    if (cur) {
      const prevS = cur.at(-1), gc = haversineM(prevS.p, s.p);
      if (gc <= BREAK_M) {
        const limit = 2 * gc + 100;
        const score = s.cands.map(() => -Infinity), back = s.cands.map(() => -1), legs = s.cands.map(() => null);
        prevS.cands.forEach((ci, i) => {
          if (prevS.score[i] === -Infinity) return;
          const D = dijkstra(G, ci, limit);
          s.cands.forEach((cj, j) => {
            const r = routeTo(G, ci, D, cj);
            if (!Number.isFinite(r.d)) return;
            const sc = prevS.score[i] - Math.abs(r.d - gc) / BETA + em[j];
            if (sc > score[j]) { score[j] = sc; back[j] = i; legs[j] = { d: r.d, nodes: r.end === -1 ? [] : chainNodes(G, D, r.end) }; }
          });
        });
        if (score.some(Number.isFinite)) { cur.push({ ...s, score, back, legs }); continue; }
      }
    }
    cur = [{ ...s, score: em, back: em.map(() => -1), legs: em.map(() => null) }];
    chains.push(cur);
  }
  // Terugwerken per keten.
  const lines = [], bridges = [];
  let distanceM = 0, lastEnd = null;
  for (const ch of chains) {
    let j = ch.at(-1).score.indexOf(Math.max(...ch.at(-1).score));
    const line = [];
    for (let k = ch.length - 1; k >= 0; k--) {
      const s = ch[k], c = s.cands[j];
      line.push(candPt(G, c));
      if (k > 0) { const leg = s.legs[j]; line.push(...[...leg.nodes].reverse()); j = s.back[j]; }
    }
    line.reverse();
    if (lastEnd) {
      const sp = shortestPath(G.graph, { lat: lastEnd[0], lon: lastEnd[1] }, { lat: line[0][0], lon: line[0][1] });
      if (sp) { distanceM += sp.distanceM; bridges.push(sp.path); }
      else { distanceM += haversineM({ lat: lastEnd[0], lon: lastEnd[1] }, { lat: line[0][0], lon: line[0][1] }); bridges.push([lastEnd, line[0]]); }
    }
    const clean = SPUR_M > 0 ? dropSpurs(line) : line;
    distanceM += lineLen(clean);
    lines.push(clean); lastEnd = clean.at(-1);
  }
  return { lines, bridges, distanceM: Math.round(distanceM), used: pts.length, chains: chains.length };
}

const lineLen = (l) => l.reduce((t, q, i) => t + (i ? haversineM(ll(l[i - 1]), ll(q)) : 0), 0);
/**
 * Heen-en-weer-uitsteeksels (GPS-ruis: kandidaat schiet een kruispunt of segment voorbij en komt terug) eruit,
 * NIET-cascaderend: gemeten op de oorspronkelijke lijn. Keert de lijn vanaf punt i binnen 2·SPUR_M + 4 m (totale
 * heen-en-terug-lengte) terug naar (binnen 2 m van) punt i, dan vervalt dat stuk en gaat het verder ná het terugkeerpunt.
 * Langere heen-en-weers blijven staan. (Eerdere versie werkte op de al ingekorte lijn en verwijderde zo, omdat de
 * terugweg over dezelfde OSM-knopen loopt, ook echte heen-en-weers van elke lengte — cascadefout, review Taak 15.)
 */
function dropSpurs(line) {
  const lim = 2 * SPUR_M + 4, out = [];
  for (let i = 0; i < line.length;) {
    out.push(line[i]);
    let back = -1, L = 0;
    for (let j = i + 1; j < line.length; j++) {
      L += haversineM(ll(line[j - 1]), ll(line[j]));
      if (L > lim) break;
      if (j >= i + 2 && haversineM(ll(line[i]), ll(line[j])) < 2) back = j;
    }
    i = back > 0 ? back + 1 : i + 1;
  }
  return out;
}

// ---------- criterium c ----------
const ll = (q) => ({ lat: q[0], lon: q[1] });
function distToPolyline(p, poly) {
  let best = Infinity; const k = Math.cos((p.lat * Math.PI) / 180);
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i];
    const bx = (b.lon - a.lon) * k * M, by = (b.lat - a.lat) * M, px = (p.lon - a.lon) * k * M, py = (p.lat - a.lat) * M;
    const L2 = bx * bx + by * by, t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - t * bx, py - t * by));
  }
  return best;
}
/** Bemonstert elke lijn per ≤ 5 m; meters binnen/buiten C_M van het ruwe spoor; runs buiten C_M met soort. */
function criterionC(pieces, raw) {
  let inM = 0, total = 0; const runs = []; let run = null;
  for (const { line, kind } of pieces) {
    for (let i = 1; i < line.length; i++) {
      const a = ll(line[i - 1]), b = ll(line[i]), L = haversineM(a, b), n = Math.max(1, Math.ceil(L / 5));
      for (let s = 0; s < n; s++) {
        const f = (s + 0.5) / n, p = { lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon) };
        const d = distToPolyline(p, raw), seg = L / n; total += seg;
        if (d <= C_M) { inM += seg; run = null; continue; }
        if (!run || run.kind !== kind) { run = { kind, m: 0, maxD: 0, at: p }; runs.push(run); }
        run.m += seg; run.maxD = Math.max(run.maxD, d);
      }
    }
    run = null;
  }
  return { share: total ? inM / total : 1, totalM: Math.round(total), runs: runs.map((r) => ({ ...r, m: Math.round(r.m), maxD: Math.round(r.maxD) })) };
}

// ---------- hoofdprogramma ----------
async function fetchOverpass(query) {
  let last;
  for (const url of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try { return await postOverpass(url, query); } catch (e) { last = e; console.warn(`Overpass ${url}: ${e.cause?.message ?? e.message}`); }
  }
  throw last;
}

const dbFile = arg('db'), hikeId = Number(arg('hike') ?? 2), out = arg('out');
if (!dbFile || !out) { console.error('Gebruik: node scripts/spike-mapmatch.js --db <kopie.db> --hike 2 --out <map>'); process.exit(1); }
const wanted = (arg('teams') ?? 'Blauw,Groen,Rode').split(',');
const repo = createRepo(openDb(dbFile)); // migreert de KOPIE (hike_graph) zodat het wegennet erin bewaard kan worden
const hike = repo.getHike(hikeId);
let t0 = performance.now();
const graph = await createWalkGraph({ repo, fetchOverpass }).ensure(hikeId);
if (!graph) throw new Error('Geen wegennet');
const G = prepare(graph);
console.log(`Wegennet: ${graph.nodes.length} knopen, ${graph.edges.length} segmenten (laden/ophalen + index ${Math.round(performance.now() - t0)} ms, niet meegeteld)`);

const rep = replay({ db: dbFile, hikeId });
const maxAcc = Math.min(hike.settings?.maxAccuracyM ?? Infinity, 25);
const results = [], data = { route: hike.route.map((p) => [p.lat, p.lon]), teams: [] };
for (const team of repo.listTeams(hikeId).filter((t) => wanted.some((w) => t.name.toLowerCase().includes(w.toLowerCase())))) {
  const fixes = repo.listFixes({ hikeId, teamId: team.id });
  const rt = rep.teams.find((t) => t.name === team.name);
  const start = rt.clock.find((c) => c.type === 'start')?.at ?? -Infinity, fin = rt.clock.findLast((c) => c.type === 'finish')?.at ?? Infinity;
  const win = fixes.filter((f) => typeof f.accuracy === 'number' && f.accuracy <= maxAcc && f.ts >= start && f.ts <= fin);
  const rawAll = fixes.reduce((s, f, i) => s + (i ? haversineM(fixes[i - 1], f) : 0), 0);
  const rawWin = win.reduce((s, f, i) => s + (i ? haversineM(win[i - 1], f) : 0), 0);
  const filtered = walkedDistanceM(fixes, { maxAccuracyM: hike.settings?.maxAccuracyM, fromTs: start, toTs: fin });
  const archive = teamDistanceM(fixes, repo.listClockEvents(team.id), hike.settings, Date.now());
  // Archiefvariant van het venster (echte klokevents) voor de vergelijking.
  t0 = performance.now();
  const m = mapMatch(G, win);
  const ms = performance.now() - t0;
  const c = criterionC([...m.lines.map((line) => ({ line, kind: 'hmm' })), ...m.bridges.map((line) => ({ line, kind: 'brug' }))], win);
  results.push({ team: team.name, fixes: fixes.length, win: win.length, used: m.used, chains: m.chains, rawAll: Math.round(rawAll),
    rawWin: Math.round(rawWin), filtered, replayDist: rt.distanceM, archive, matched: m.distanceM, ms: Math.round(ms),
    msPer1500: Math.round((ms * 1500) / Math.max(1, win.length)), cShare: c.share, cTotal: c.totalM, runs: c.runs });
  data.teams.push({ name: team.name, color: team.color, raw: win.map((f) => [f.lat, f.lon]), matched: m.lines, bridges: m.bridges,
    off: c.runs.map((r) => ({ at: [r.at.lat, r.at.lon], m: r.m, kind: r.kind })) });
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'data.js'), `window.DATA = ${JSON.stringify(data)};`);
cpSync(resolve('node_modules/leaflet/dist'), join(out, 'leaflet'), { recursive: true });
for (const r of results) {
  console.log(`\n${r.team}: ${r.fixes} fixes, ${r.win} in venster (acc ≤ ${maxAcc}), ${r.used} na uitdunnen, ${r.chains} keten(s)`);
  console.log(`  ruw: alle fixes ${r.rawAll} m, venster ${r.rawWin} m | gefilterd (Taak 14, replayvenster) ${r.filtered} m` +
    ` [replay ${r.replayDist} m, archief ${r.archive} m] | gematcht ${r.matched} m | rekentijd ${r.ms} ms (${r.msPer1500} ms/1500 fixes)`);
  console.log(`  c: ${(100 * r.cShare).toFixed(1)} % van ${r.cTotal} m gematcht spoor ≤ ${C_M} m van het ruwe spoor`);
  for (const x of r.runs.filter((x) => x.m >= 5)) console.log(`    buiten ${C_M} m: ${x.m} m (${x.kind}, max ${x.maxD} m)`);
}
console.log(`\nUitvoer: ${join(out, 'data.js')}`);
