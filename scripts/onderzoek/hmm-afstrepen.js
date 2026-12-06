// Ronde 4 Taak 8 (H8, O8.1–O8.4): prototype "afstrepen over het gematchte spoor" (HMM/Viterbi over het wegennet). Alleen onderzoek;
// de app (server/) verandert niet.
//
// Werkwijze (zelfde model als server/geo/mapmatch.js, maar stap voor stap zodat het ook live kan):
// - Fixes: nauwkeurigheid ≤ maxAccuracyM (50 m, de instelling van de hike; NIET de grens van 25 m uit cleanFixes), sprongen eruit
//   (dropJumps), uitdunnen tot ≥ 10 m tussen bewaarde punten. Geen mediaanfilter (dat kijkt vooruit en past niet bij live).
// - Kandidaten: projecties op wegstukken binnen SEARCH_M (max. MAX_CAND). Emissie −½(d/σ)², overgang −|netwerkafstand − hemelsbreed|/β
//   (begrensde Dijkstra). Geen straf voor het wegtype: een rijbaan in een woonwijk telt even zwaar als een voetpad.
// - Variant `gang`: wegstukken die met een routestuk in dezelfde gang liggen (zelfdeGang uit Taak 7: ≤ 12 m, < 20°) zijn gelijkwaardig
//   aan de route: hun kandidaten krijgen de kleinste afstand binnen die gang, en hun punt telt bij het afstrepen als het punt op de route.
// - Variant `offroad`: per stap een extra toestand "buiten het wegennet" (positie = de fix zelf) met emissie ln(P_OFF) en een vaste
//   wisselstraf; zoekstraal ruimer (OFF_SEARCH_M), zodat ook slechte fixes nog een weg vinden, zonder dat een stuk door een weiland op
//   een verre weg wordt gedrukt. Buiten het wegennet streept nooit af.
// - Afstrepen: een checkpoint is gepasseerd als het gematchte spoor (punten + de wegstukken ertussen) binnen R_M van de kruispuntknoop
//   komt. Elke nieuwe passage (eerst > UIT_M weg) streept het laagste nog open volgnummer op die plek af.
// - Achteraf: één Viterbi over het hele spoor, tijd = tijd van de fix. Live met vaste vertraging L: zodra een fix binnenkomt met
//   ts ≥ ts_k + L wordt stap k vastgelegd (terugwerken vanaf de beste toestand nu); tijd = ontvangsttijd van die fix.
//   Eén voorwaartse pass levert de beslissingen voor alle vertragingen.
import { Heap, shortestPath } from '../../server/geo/shortestPath.js';
import { dropJumps } from '../../server/logic/distance.js';
import { zelfdeGang, puntTotStuk, OP_ROUTE_M, GANG_M } from './parallelCheck.js';

export const HMM = { SEARCH_M: 30, MAX_CAND: 8, SIGMA_M: 10, BETA_M: 15, MIN_GAP_M: 10, BREAK_M: 200, GAP_MS: 60_000,
  R_M: 10, UIT_M: 30, MAX_ACC_M: 50, OFF_SEARCH_M: 100, P_OFF: 0.05, WISSEL: 1 };
export const HMM_VARIANTEN = { hmm: { gang: false, offroad: false }, 'hmm+gang': { gang: true, offroad: false }, 'hmm+gang+offroad': { gang: true, offroad: true } };
export const VERTRAGINGEN = [30, 60, 120];
/** Namen van de beslissingen per variant: `<variant> achteraf`, `<variant> live30`, … */
export const MODI = ['achteraf', ...VERTRAGINGEN.map((l) => `live${l}`)];

const M = 111_195, CELL = 50;

/**
 * Wegennet { nodes: [[lat, lon]], edges: [[a, b, len]] } + route [[lat, lon]] → voorbereide graaf in lokale meters, met per wegstuk
 * het routestuk van zijn gang (of −1).
 */
export function bereidGraaf(graph, route = []) {
  if (!graph?.nodes?.length || !graph.edges?.length) return null;
  const lat0 = graph.nodes[0][0], k = Math.cos((lat0 * Math.PI) / 180);
  const toXY = (lat, lon) => ({ x: lon * k * M, y: lat * M });
  const xy = graph.nodes.map(([la, lo]) => toXY(la, lo));
  const adj = Array.from({ length: graph.nodes.length }, () => []);
  const grid = new Map(), key = (cx, cy) => cx * 1e6 + cy;
  graph.edges.forEach(([a, b, len], e) => {
    adj[a].push(b, len); adj[b].push(a, len);
    const A = xy[a], B = xy[b];
    for (let cx = Math.floor(Math.min(A.x, B.x) / CELL); cx <= Math.floor(Math.max(A.x, B.x) / CELL); cx++)
      for (let cy = Math.floor(Math.min(A.y, B.y) / CELL); cy <= Math.floor(Math.max(A.y, B.y) / CELL); cy++) {
        const c = grid.get(key(cx, cy)); c ? c.push(e) : grid.set(key(cx, cy), [e]);
      }
  });
  // routestukken + gang per wegstuk
  const R = route.map(([la, lo]) => toXY(la, lo));
  const rs = [];
  for (let i = 1; i < R.length; i++) if (R[i].x !== R[i - 1].x || R[i].y !== R[i - 1].y) rs.push({ a: R[i - 1], b: R[i] });
  const rgrid = new Map();
  rs.forEach((s, n) => {
    for (let cx = Math.floor(Math.min(s.a.x, s.b.x) / CELL); cx <= Math.floor(Math.max(s.a.x, s.b.x) / CELL); cx++)
      for (let cy = Math.floor(Math.min(s.a.y, s.b.y) / CELL); cy <= Math.floor(Math.max(s.a.y, s.b.y) / CELL); cy++) {
        const c = rgrid.get(key(cx, cy)); c ? c.push(n) : rgrid.set(key(cx, cy), [n]);
      }
  });
  const rsRond = (p, r) => {
    const uit = new Set();
    for (let cx = Math.floor((p.x - r) / CELL); cx <= Math.floor((p.x + r) / CELL); cx++)
      for (let cy = Math.floor((p.y - r) / CELL); cy <= Math.floor((p.y + r) / CELL); cy++) for (const n of rgrid.get(key(cx, cy)) ?? []) uit.add(n);
    return uit;
  };
  const gangRS = new Int32Array(graph.edges.length).fill(-1);
  if (rs.length) graph.edges.forEach(([a, b], e) => {
    const A = xy[a], B = xy[b], mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    let best = -1, bd = Infinity;
    for (const n of rsRond(mid, GANG_M + 30)) {
      const s = rs[n];
      const opRoute = puntTotStuk(A, s.a, s.b).d <= OP_ROUTE_M && puntTotStuk(B, s.a, s.b).d <= OP_ROUTE_M;
      if (opRoute || zelfdeGang({ a: A, b: B }, s)) { const d = puntTotStuk(mid, s.a, s.b).d; if (d < bd) { bd = d; best = n; } }
    }
    gangRS[e] = best;
  });
  // knoop → routestuk van een incident gang-wegstuk (voor knopen in de tussenstukken)
  const nodeRS = new Int32Array(graph.nodes.length).fill(-1);
  graph.edges.forEach(([a, b], e) => { if (gangRS[e] >= 0) { if (nodeRS[a] < 0) nodeRS[a] = gangRS[e]; if (nodeRS[b] < 0) nodeRS[b] = gangRS[e]; } });
  return { graph, xy, adj, grid, toXY, rs, gangRS, nodeRS, key };
}

function kandidaten(G, p, searchM, maxCand) {
  const seen = new Set(), out = [];
  for (let cx = Math.floor((p.x - searchM) / CELL); cx <= Math.floor((p.x + searchM) / CELL); cx++)
    for (let cy = Math.floor((p.y - searchM) / CELL); cy <= Math.floor((p.y + searchM) / CELL); cy++)
      for (const e of G.grid.get(G.key(cx, cy)) ?? []) {
        if (seen.has(e)) continue;
        seen.add(e);
        const [a, b, len] = G.graph.edges[e];
        const { d, t } = puntTotStuk(p, G.xy[a], G.xy[b]);
        if (d <= searchM) out.push({ e, a, b, t, len, d });
      }
  out.sort((x, y) => x.d - y.d);
  return out.slice(0, maxCand);
}
const kandPt = (G, c) => { const A = G.xy[c.a], B = G.xy[c.b]; return { x: A.x + c.t * (B.x - A.x), y: A.y + c.t * (B.y - A.y) }; };

function dijkstra(G, c, limit) {
  const dist = new Map(), prev = new Map(), done = new Set(), heap = new Heap();
  for (const [n, d] of [[c.a, c.t * c.len], [c.b, (1 - c.t) * c.len]]) if (d < (dist.get(n) ?? Infinity)) { dist.set(n, d); prev.set(n, -1); heap.push(d, n); }
  while (heap.size) {
    const [du, u] = heap.pop();
    if (du > limit) break;
    if (done.has(u)) continue;
    done.add(u);
    const a = G.adj[u];
    for (let i = 0; i < a.length; i += 2) {
      const v = a[i], nd = du + a[i + 1];
      if (nd <= limit && nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); heap.push(nd, v); }
    }
  }
  return { dist, prev };
}
function routeNaar(from, D, to) {
  let d = Infinity, end = null;
  if (from.e === to.e) { d = Math.abs(from.t - to.t) * from.len; end = -1; }
  const ca = (D.dist.get(to.a) ?? Infinity) + to.t * to.len, cb = (D.dist.get(to.b) ?? Infinity) + (1 - to.t) * to.len;
  if (ca < d) { d = ca; end = to.a; }
  if (cb < d) { d = cb; end = to.b; }
  return { d, end };
}
function legKnopen(D, end) {
  const out = [];
  if (end === -1 || end == null) return out;
  for (let u = end; u !== -1 && u !== undefined; u = D.prev.get(u)) out.push(u);
  return out.reverse();
}

/**
 * Fixes → punten voor het model: nauwkeurigheid, sprongen, uitdunnen. Let op: draait op de hele fixreeks. dropJumps houdt fixes vast tot
 * REANCHOR_N (3) en kan tot MAX_POP (2) eerder bewaarde punten weghalen; live kijkt dit prototype dus tot ± 3 fixes vooruit (niet causaal).
 */
export function voorbewerk(fixes, P = HMM) {
  const good = dropJumps(fixes.filter((f) => typeof f.accuracy === 'number' && f.accuracy <= P.MAX_ACC_M).sort((a, b) => a.ts - b.ts));
  const out = [];
  for (const f of good) {
    const last = out.at(-1);
    if (!last || f.ts - last.ts > P.GAP_MS || Math.hypot((f.lat - last.lat) * M, (f.lon - last.lon) * M * Math.cos((f.lat * Math.PI) / 180)) >= P.MIN_GAP_M) out.push(f);
  }
  return out;
}

/**
 * Voorwaartse Viterbi-pass. → stappen [{ p (xy), ts, rcv, cands, score, back, legs, keten }]. Toestand index cands.length = buiten
 * het wegennet (alleen met offroad). Een nieuwe keten begint als er geen overgang mogelijk is of het hemelsbreed > BREAK_M is.
 * opts: { gang, offroad, P }. Met `opStap(j, stappen)` na elke stap (live beslissen).
 */
export function viterbi(G, fixes, { gang = false, offroad = false, P = HMM, opStap } = {}) {
  const pts = voorbewerk(fixes, P);
  const search = offroad ? P.OFF_SEARCH_M : P.SEARCH_M, lnOff = Math.log(P.P_OFF);
  const stappen = [];
  let keten = -1;
  for (const f of pts) {
    const p = G.toXY(f.lat, f.lon);
    const cands = kandidaten(G, p, search, P.MAX_CAND);
    if (!cands.length && !offroad) continue;
    // emissie; met gang: kleinste afstand binnen dezelfde gang
    let dEff = cands.map((c) => c.d);
    if (gang) {
      const min = new Map();
      cands.forEach((c) => { const g = G.gangRS[c.e]; if (g >= 0 && c.d < (min.get(g) ?? Infinity)) min.set(g, c.d); });
      dEff = cands.map((c) => (G.gangRS[c.e] >= 0 ? min.get(G.gangRS[c.e]) : c.d));
    }
    const em = dEff.map((d) => -0.5 * (d / P.SIGMA_M) ** 2);
    if (offroad) em.push(lnOff);
    const n = em.length, off = offroad ? cands.length : -1;
    const s = { p, ts: f.ts, rcv: f.rcv ?? f.ts, cands, em, score: em.slice(), back: new Int32Array(n).fill(-1), legs: new Array(n).fill(null), keten };
    const prev = stappen.at(-1);
    let doorgaan = false;
    if (prev && prev.keten === keten && keten >= 0) {
      const gc = Math.hypot(p.x - prev.p.x, p.y - prev.p.y);
      if (gc <= P.BREAK_M) {
        const score = new Array(n).fill(-Infinity), back = new Int32Array(n).fill(-1), legs = new Array(n).fill(null);
        const limit = 2 * gc + 100;
        prev.score.forEach((ps, i) => {
          if (ps === -Infinity) return;
          if (i === prev.cands.length) { // vanuit buiten het wegennet
            for (let j = 0; j < n; j++) { const sc = ps + (j === off ? 0 : -P.WISSEL) + em[j]; if (sc > score[j]) { score[j] = sc; back[j] = i; legs[j] = []; } }
            return;
          }
          const ci = prev.cands[i], D = dijkstra(G, ci, limit);
          cands.forEach((cj, j) => {
            const r = routeNaar(ci, D, cj);
            if (!Number.isFinite(r.d)) return;
            const sc = ps - Math.abs(r.d - gc) / P.BETA_M + em[j];
            if (sc > score[j]) { score[j] = sc; back[j] = i; legs[j] = r; legs[j].D = D; }
          });
          if (off >= 0) { const sc = ps - P.WISSEL + em[off]; if (sc > score[off]) { score[off] = sc; back[off] = i; legs[off] = []; } }
        });
        if (score.some(Number.isFinite)) {
          const mx = Math.max(...score);
          s.score = score.map((x) => x - mx); s.back = back;
          // tussenknopen pas nu uitrekenen (alleen voor de winnaars per toestand)
          s.legs = legs.map((l) => (l && l.D ? legKnopen(l.D, l.end) : l));
          doorgaan = true;
        }
      }
    }
    if (!doorgaan) { keten++; s.keten = keten; const mx = Math.max(...em); s.score = em.map((x) => x - mx); }
    stappen.push(s);
    opStap?.(stappen.length - 1, stappen);
  }
  return stappen;
}

const argmax = (a) => { let b = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[b]) b = i; return b; };

/**
 * Beslissingen: per stap de vastgelegde toestand en het beslismoment. → { achteraf: [{ st, at }], live30: …, … }
 * Achteraf: terugwerken per keten vanaf de beste eindtoestand; at = ts. Live L: zie bovenaan.
 */
export function beslis(G, fixes, opts = {}) {
  const lags = opts.vertragingen ?? VERTRAGINGEN;
  const live = lags.map((L) => ({ L, st: [], at: [], tot: 0 }));
  // terugwerken vanaf stap j (beste toestand nu) en de stappen doel.tot … doel.grens vastleggen met beslismoment `at`
  const legVast = (stappen, j, doel, at) => {
    let s = argmax(stappen[j].score);
    for (let k = j; k >= doel.tot; k--) {
      if (k <= doel.grens) { doel.st[k] = s; doel.at[k] = at; }
      if (k === 0 || stappen[k - 1].keten !== stappen[k].keten) break;
      s = stappen[k].back[s] >= 0 ? stappen[k].back[s] : argmax(stappen[k - 1].score);
    }
  };
  const stappen = viterbi(G, fixes, { ...opts, opStap: (j, S) => {
    const nu = S[j];
    for (const d of live) {
      // vorige keten afgesloten: alles daarvan vastleggen
      if (j > 0 && S[j - 1].keten !== nu.keten && d.tot < j) { d.grens = j - 1; legVast(S, j - 1, d, nu.rcv); d.tot = j; }
      let g = d.tot - 1;
      while (g + 1 <= j && S[g + 1].ts <= nu.ts - d.L * 1000) g++;
      if (g >= d.tot) { d.grens = g; legVast(S, j, d, nu.rcv); d.tot = g + 1; }
    }
  } });
  const n = stappen.length, eind = n ? stappen[n - 1].rcv : 0;
  for (const d of live) if (d.tot < n) { d.grens = n - 1; legVast(stappen, n - 1, d, eind); d.tot = n; }
  const ach = { st: [], at: [] };
  for (let k = n - 1; k >= 0;) {
    let s = argmax(stappen[k].score), j = k;
    for (; j >= 0 && stappen[j].keten === stappen[k].keten; j--) {
      ach.st[j] = s; ach.at[j] = stappen[j].ts;
      if (j > 0 && stappen[j - 1].keten === stappen[j].keten) s = stappen[j].back[s] >= 0 ? stappen[j].back[s] : argmax(stappen[j - 1].score);
    }
    k = j;
  }
  const out = { stappen, achteraf: ach };
  for (const d of live) out[`live${d.L}`] = { st: d.st, at: d.at };
  return out;
}

/** Punt voor het afstrepen: met gang geprojecteerd op het routestuk van de gang. */
function afstreepPunt(G, q, rsIdx, gang) {
  if (!gang || rsIdx < 0) return q;
  const s = G.rs[rsIdx], bx = s.b.x - s.a.x, by = s.b.y - s.a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((q.x - s.a.x) * bx + (q.y - s.a.y) * by) / L2)) : 0;
  return { x: s.a.x + t * bx, y: s.a.y + t * by };
}

/**
 * Spoor + checkpoints → hits [{ seq, at }]. cps: [{ seq, lat, lon }]. besl = { st, at } uit beslis(). Met gang: punten op een
 * gang-wegstuk tellen als hun projectie op de route.
 */
export function strepen(G, stappen, besl, cps, { gang = false, P = HMM } = {}) {
  // checkpoints op dezelfde plek (≤ 1 m) vormen één groep; elke passage streept het laagste open volgnummer af
  const groepen = [];
  for (const c of [...cps].sort((a, b) => a.seq - b.seq)) {
    const q = G.toXY(c.lat, c.lon);
    const g = groepen.find((x) => Math.hypot(x.q.x - q.x, x.q.y - q.y) <= 1);
    if (g) g.seqs.push(c.seq); else groepen.push({ q, seqs: [c.seq], binnen: false });
  }
  const hits = [];
  let vorig = null, vorigKeten = -1;
  const lijnstuk = (a, b, at) => {
    for (const g of groepen) {
      const { d } = puntTotStuk(g.q, a, b);
      if (d <= P.R_M && !g.binnen && g.seqs.length) { g.binnen = true; hits.push({ seq: g.seqs.shift(), at }); }
      else if (g.binnen && Math.hypot(b.x - g.q.x, b.y - g.q.y) > P.UIT_M) g.binnen = false;
    }
  };
  for (let k = 0; k < stappen.length; k++) {
    const s = besl.st[k]; if (s === undefined) continue;
    const S = stappen[k], at = besl.at[k];
    if (s === S.cands.length) { vorig = null; vorigKeten = S.keten; continue; } // buiten het wegennet: streept niet af, breekt het spoor
    const c = S.cands[s], pt = afstreepPunt(G, kandPt(G, c), G.gangRS[c.e], gang);
    const lijn = [];
    if (vorig && vorigKeten === S.keten && S.back[s] >= 0 && S.legs[s]) {
      for (const u of S.legs[s]) lijn.push(afstreepPunt(G, G.xy[u], G.nodeRS[u], gang));
    } else if (vorig && vorigKeten !== S.keten && vorig.ll) {
      // nieuwe keten: overbruggen met het kortste pad (zoals matchTrack), als dat niet onzinnig lang is
      const sp = shortestPath(G.graph, vorig.ll, kandLL(G, c));
      const gc = Math.hypot(pt.x - vorig.x, pt.y - vorig.y);
      if (sp && sp.distanceM <= 2 * gc + 200) for (const [la, lo] of sp.path) lijn.push(G.toXY(la, lo));
    }
    lijn.push(pt);
    let a = vorig ?? lijn[0];
    for (const b of lijn) { lijnstuk(a, b, at); a = b; }
    vorig = { ...pt, ll: kandLL(G, c) }; vorigKeten = S.keten;
  }
  return hits;
}
const kandLL = (G, c) => { const A = G.graph.nodes[c.a], B = G.graph.nodes[c.b]; return { lat: A[0] + c.t * (B[0] - A[0]), lon: A[1] + c.t * (B[1] - A[1]) }; };

/**
 * Alles in één: graaf (voorbereid met bereidGraaf) + fixes + checkpoints → { [modus]: hits[], ms } voor één variant.
 * Zonder wegennet (G null): null (de aanroeper valt terug op het huidige gedrag).
 */
export function hmmAfstrepen(G, fixes, cps, { gang = false, offroad = false, P = HMM, vertragingen = VERTRAGINGEN } = {}) {
  if (!G) return null;
  const t0 = performance.now();
  const b = beslis(G, fixes, { gang, offroad, P, vertragingen });
  const uit = { achteraf: strepen(G, b.stappen, b.achteraf, cps, { gang, P }) };
  for (const L of vertragingen) uit[`live${L}`] = strepen(G, b.stappen, b[`live${L}`], cps, { gang, P });
  uit.ms = performance.now() - t0; uit.stappen = b.stappen.length;
  return uit;
}
