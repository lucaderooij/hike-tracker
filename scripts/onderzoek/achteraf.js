#!/usr/bin/env node
// Ronde 4 Taak 9 (H3, H6, O9.1–O9.4): prototype "achteraf vaststellen welke checkpoints gepasseerd zijn". Alleen onderzoek; de app
// (server/, public/) verandert niet. Alle parameters zijn VOORAF vastgelegd in docs/DECISIONS.md (ronde 4 taak 9) en daarna niet getuned.
//
// Per team per checkpoint: { seq, status: 'gehaald' | 'niet', kans, at, handmatig, uitleg }. Methodes:
//  m1  Kalman-smoother (vooruit + terug, RTS) over alle fixes; gehaald als het vloeiende spoor ≤ R_M van het checkpoint komt.
//      kans = Φ((R_M − d) / σ), σ = onzekerheid van het vloeiende punt.
//  m2  HMM over het wegennet (Taak 8, variant hmm+gang+offroad, ongewijzigd). Geen kans (0/1); zonder wegennet: niet beschikbaar.
//  m3  Kans uit alle fixes rond de passage: kleinste afstand d van het fixspoor (lijnstukken) tot het checkpoint, σ uit de gemelde
//      nauwkeurigheid van de fixes rond de passage × risicofactor (Taak 6) / √min(n, 3), plus een gat-term voor lange lijnstukken.
//      kans = P(gepasseerd | d) met H1: werkelijke afstand 0, H0: werkelijke afstand ALT_M (35 m), prior ½. Gehaald als kans ≥ M3_DREMPEL.
//  m4  Combinatie: gehaald als ≥ 2 van m1, m2, m3 het zeggen (zonder m2: m1 én m3). kans = gemiddelde van k1, k3 en (m2 ? 1 : 0).
// Handmatige keuzes van leiding (tabel `overrides`: status 'hit' = handmatig gehaald, elke andere status = handmatig niet) winnen altijd.
//
//   node scripts/onderzoek/achteraf.js --db <KOPIE.db> --hike <id> [--methode m4]   → alleen aantallen per team (geen namen/coördinaten)
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { dropJumps } from '../../server/logic/distance.js';
import { puntTotStuk } from './parallelCheck.js';
import { hmmAfstrepen, HMM_VARIANTEN } from './hmm-afstrepen.js';

export const ACHTERAF = {
  MAX_ACC_M: 50,       // zoals maxAccuracyM van de hike en de HMM
  GAP_S: 120,          // m1: langer gat → nieuw stuk (niet overbruggen)
  R_M: 15,             // m1: zelfde straal als live (radiusM)
  UIT_M: 30,           // passage voorbij: weer > 30 m weg
  Q: 0.3,              // m1: procesruis (witte versnelling), m²/s³
  ACC_SIGMA: 0.7,      // gemelde nauwkeurigheid → σ per as
  MIN_ACC_M: 3,
  BEZOEK_M: 50,        // m3: een bezoek begint als het fixspoor ≤ 50 m komt …
  WEG_M: 60,           // … en eindigt als een fix > 60 m weg is
  ROND_M: 25,          // m3: fixes "rond de passage": ≤ d + 25 m
  N_MAX: 3,            // m3: fouten zijn in de tijd gecorreleerd → hoogstens √3 winst
  ALT_M: 35,           // m3: H0 = 35 m ernaast (grondwaarheid "niet" is > 30 m)
  GAT_VRIJ_M: 30, GAT_F: 0.25, // m3: lijnstuk > 30 m: extra σ = 0,25 × (lengte − 30)
  M3_DREMPEL: 0.6,
  RISICO_F: { laag: 1, midden: 1.25, hoog: 1.5 },
};
export const METHODES = ['m1', 'm2', 'm3', 'm4'];
const M = 111_195;

const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x) { // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}

/** Bruikbare fixes: nauwkeurigheid ≤ MAX_ACC_M, gesorteerd, sprongen eruit (dropJumps, zoals de server). */
export function bruikbaar(fixes, P = ACHTERAF) {
  return dropJumps(fixes.filter((f) => typeof f.accuracy === 'number' && f.accuracy <= P.MAX_ACC_M).sort((a, b) => a.ts - b.ts));
}

/** Checkpoints → groepen op dezelfde plek (≤ 1 m); elke passage streept het laagste open volgnummer af (zoals Taak 8). */
function groepen(cps, xy) {
  const gs = [];
  for (const c of [...cps].sort((a, b) => a.seq - b.seq)) {
    const q = xy(c.lat, c.lon);
    const g = gs.find((x) => Math.hypot(x.q.x - q.x, x.q.y - q.y) <= 1);
    if (g) g.seqs.push(c.seq); else gs.push({ q, seqs: [c.seq], risico: c.risico ?? null });
  }
  return gs;
}

// ---------- m1: Kalman-smoother (RTS), per as een [positie, snelheid]-model ----------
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
    // C = Pf F' Pp⁻¹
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

/** Vloeiend spoor: [[{ x, y, ts, sig }]] per stuk (gaten > GAP_S breken het spoor). */
export function smooth(pts, P = ACHTERAF) {
  const stukken = []; let cur = [];
  for (const p of pts) { if (cur.length && p.ts - cur.at(-1).ts > P.GAP_S * 1000) { stukken.push(cur); cur = []; } cur.push(p); }
  if (cur.length) stukken.push(cur);
  return stukken.map((s) => {
    const ts = s.map((p) => p.ts), rs = s.map((p) => (P.ACC_SIGMA * Math.max(P.MIN_ACC_M, p.acc)) ** 2);
    const X = rts1(s.map((p) => p.x), ts, rs, P.Q), Y = rts1(s.map((p) => p.y), ts, rs, P.Q);
    return s.map((p, k) => ({ x: X.x[k], y: Y.x[k], ts: p.ts, sig: Math.sqrt((X.v[k] + Y.v[k]) / 2) }));
  });
}

function m1(gs, pts, P) {
  const hits = [], best = new Map();
  for (const st of smooth(pts, P)) {
    for (const g of gs) g.binnen = null;
    for (let k = 0; k < st.length; k++) {
      const a = st[Math.max(0, k - 1)], b = st[k];
      for (const g of gs) {
        const { d, t } = puntTotStuk(g.q, a, b);
        const sig = a.sig + t * (b.sig - a.sig), at = Math.round(a.ts + t * (b.ts - a.ts));
        const kans = Phi((P.R_M - d) / Math.max(sig, 0.5));
        for (const s of g.seqs) if (!best.has(s) || d < best.get(s).d) best.set(s, { d, kans });
        if (g.binnen) { if (d < g.binnen.d) Object.assign(g.binnen, { d, kans, at }); if (Math.hypot(b.x - g.q.x, b.y - g.q.y) > P.UIT_M) g.binnen = null; }
        else if (d <= P.R_M && g.open.length) { const h = { seq: g.open.shift(), d, kans, at }; hits.push(h); g.binnen = h; }
      }
    }
  }
  return { hits, best };
}

// ---------- m3: kans uit de fixes rond de passage ----------
export function kansM3(d, sigma, P = ACHTERAF) {
  const l = ((d * d) - (d - P.ALT_M) ** 2) / (2 * sigma * sigma); // ln L0/L1
  return 1 / (1 + Math.exp(Math.max(-700, Math.min(700, l))));
}
function m3(gs, pts, P) {
  const hits = [], best = new Map();
  for (const g of gs) {
    const rf = P.RISICO_F[g.risico] ?? 1;
    const dist = pts.map((p) => Math.hypot(p.x - g.q.x, p.y - g.q.y));
    let bez = null;
    const sluit = () => {
      if (!bez) return;
      const { k, d, t } = bez.min, a = pts[k - 1] ?? pts[k], b = pts[k];
      let rond = bez.idx.filter((i) => dist[i] <= d + P.ROND_M);
      if (!rond.length) rond = [...new Set([k - 1, k].filter((i) => i >= 0))];
      const w = rond.reduce((s, i) => s + 1 / Math.max(P.MIN_ACC_M, pts[i].acc) ** 2, 0);
      const accW = Math.sqrt(rond.length / w);
      let sigma = (P.ACC_SIGMA * accW * rf) / Math.sqrt(Math.min(rond.length, P.N_MAX));
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L > P.GAT_VRIJ_M) sigma = Math.hypot(sigma, P.GAT_F * (L - P.GAT_VRIJ_M));
      const kans = kansM3(d, sigma, P), at = Math.round(a.ts + t * (b.ts - a.ts));
      const u = { d, sigma, kans, n: rond.length, at };
      for (const s of g.seqs) if (!best.has(s) || kans > best.get(s).kans) best.set(s, u);
      if (kans >= P.M3_DREMPEL && g.open.length) hits.push({ seq: g.open.shift(), ...u });
      bez = null;
    };
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[k];
      const { d, t } = puntTotStuk(g.q, a, b);
      if (bez) {
        bez.idx.push(k);
        if (d < bez.min.d) bez.min = { k, d, t };
        if (dist[k] > P.WEG_M) sluit();
      } else if (d <= P.BEZOEK_M) bez = { idx: [Math.max(0, k - 1), k], min: { k, d, t } };
      // nieuw lijnstuk na een gesloten bezoek kan direct een nieuw bezoek openen (heen en terug)
    }
    sluit();
  }
  return { hits, best };
}

/**
 * Hoofdfunctie. cps: [{ seq, lat, lon, risico? ('laag'|'midden'|'hoog') }], fixes: [{ lat, lon, accuracy, ts }],
 * G: voorbereide graaf (bereidGraaf uit Taak 8) of null, overrides: [{ checkpointSeq, status }] (zoals repo.listOverrides).
 * → { methodes: { m1|m2|m3|m4: { hits: [{seq, at}], ms } }, oordeel: [{ seq, status, kans, at, handmatig, uitleg }] (voor `methode`) }
 */
export function achteraf({ cps, fixes, G = null, overrides = [], methode = 'm4', P = ACHTERAF, metM2 = null, alleOordelen = false }) {
  const out = {};
  const lat0 = cps[0]?.lat ?? fixes[0]?.lat ?? 52, k = Math.cos((lat0 * Math.PI) / 180);
  const xy = (lat, lon) => ({ x: lon * k * M, y: lat * M });
  const pts = bruikbaar(fixes, P).map((f) => ({ ...xy(f.lat, f.lon), ts: f.ts, acc: Math.max(P.MIN_ACC_M, f.accuracy) }));
  const run = (fn) => { const gs = groepen(cps, xy).map((g) => ({ ...g, open: [...g.seqs] })); const t0 = performance.now(); const r = pts.length ? fn(gs, pts, P) : { hits: [], best: new Map() }; r.ms = performance.now() - t0; return r; };
  const r1 = run(m1), r3 = run(m3);
  let r2 = null;
  if (metM2) r2 = metM2;
  else if (G) { const h = hmmAfstrepen(G, fixes, cps, { ...HMM_VARIANTEN['hmm+gang+offroad'], vertragingen: [] }); r2 = { hits: h.achteraf, ms: h.ms }; }
  const s1 = new Map(r1.hits.map((h) => [h.seq, h])), s2 = new Map((r2?.hits ?? []).map((h) => [h.seq, h])), s3 = new Map(r3.hits.map((h) => [h.seq, h]));
  const t4 = performance.now();
  const per = cps.map((c) => {
    const b1 = r1.best.get(c.seq), b3 = r3.best.get(c.seq);
    const k1 = s1.get(c.seq)?.kans ?? b1?.kans ?? 0, k3 = s3.get(c.seq)?.kans ?? b3?.kans ?? 0;
    const stem = [s1.has(c.seq), s3.has(c.seq), ...(r2 ? [s2.has(c.seq)] : [])];
    const ja = stem.filter(Boolean).length;
    const hit4 = r2 ? ja >= 2 : ja === 2;
    const ks = [k1, k3, ...(r2 ? [s2.has(c.seq) ? 1 : 0] : [])];
    const tijden = [s1, s2, s3].map((s) => s.get(c.seq)?.at).filter((x) => x != null).sort((a, b) => a - b);
    return { c, k1, k3, b1, b3, hit4, k4: ks.reduce((a, b) => a + b, 0) / ks.length, at4: hit4 ? tijden[(tijden.length - 1) >> 1] : null };
  });
  const ms4 = performance.now() - t4;
  out.m1 = { hits: r1.hits.map(({ seq, at }) => ({ seq, at })), ms: r1.ms };
  out.m2 = r2 ? { hits: r2.hits.map(({ seq, at }) => ({ seq, at })), ms: r2.ms } : null;
  out.m3 = { hits: r3.hits.map(({ seq, at }) => ({ seq, at })), ms: r3.ms };
  out.m4 = { hits: per.filter((p) => p.hit4).map((p) => ({ seq: p.c.seq, at: p.at4 })).sort((a, b) => a.at - b.at), ms: r1.ms + r3.ms + (r2?.ms ?? 0) + ms4 };
  const ov = new Map(overrides.map((o) => [o.checkpointSeq, o.status]));
  const maakOordeel = (methode) => per.map((p) => {
    const { c } = p, seq = c.seq;
    const hm = { m1: s1.get(seq), m2: s2.get(seq), m3: s3.get(seq) };
    const kans = methode === 'm1' ? p.k1 : methode === 'm3' ? p.k3 : methode === 'm2' ? (hm.m2 ? 1 : 0) : p.k4;
    const hit = methode === 'm4' ? p.hit4 : !!hm[methode];
    const at = methode === 'm4' ? p.at4 : hm[methode]?.at ?? null;
    const uitleg = {
      methode, risico: c.risico ?? null,
      dichtstbijM: p.b3 ? +p.b3.d.toFixed(1) : null, locaties: p.b3?.n ?? 0, sigmaM: p.b3 ? +p.b3.sigma.toFixed(1) : null,
      m1: { gehaald: !!hm.m1, afstandM: p.b1 ? +p.b1.d.toFixed(1) : null, kans: +p.k1.toFixed(3) },
      m2: r2 ? { gehaald: !!hm.m2 } : null,
      m3: { gehaald: !!hm.m3, kans: +p.k3.toFixed(3) },
    };
    if (ov.has(seq)) {
      const st = ov.get(seq) === 'hit' ? 'gehaald' : 'niet';
      return { seq, status: st, kans: +kans.toFixed(3), at, handmatig: true, uitleg: { ...uitleg, script: hit ? 'gehaald' : 'niet', handmatig: ov.get(seq) } };
    }
    return { seq, status: hit ? 'gehaald' : 'niet', kans: +kans.toFixed(3), at, handmatig: false, uitleg };
  });
  const oordeel = maakOordeel(methode);
  if (!alleOordelen) return { methodes: out, oordeel };
  return { methodes: out, oordeel, oordelen: Object.fromEntries(METHODES.filter((m) => m !== 'm2' || r2).map((m) => [m, maakOordeel(m)])) };
}

/** Uitlegregel voor leiding (O9.4), bv. "cp 12: gehaald (kans 94 %), 3 locaties rond de passage, dichtstbij 8 m". */
export function uitlegTekst(o) {
  const pct = Math.round(o.kans * 100);
  if (o.handmatig) return `cp ${o.seq}: ${o.status} (handmatig door leiding; script: ${o.uitleg.script}, kans ${pct} %)`;
  const d = o.uitleg.dichtstbijM == null ? 'geen locaties in de buurt' : `${o.uitleg.locaties} locaties rond de passage, dichtstbij ${String(o.uitleg.dichtstbijM).replace('.', ',')} m`;
  return `cp ${o.seq}: ${o.status} (kans ${pct} %), ${d}`;
}

/**
 * Een afgeronde hike uit een database (KOPIE): per team het oordeel. Leest checkpoints, fixes, overrides en het wegennet (hike_graph).
 * risico: optioneel Map seq → klasse. → [{ teamId, oordeel, methodes }]
 */
export async function achterafUitDb({ db, hikeId, methode = 'm4', risico = null }) {
  const { createRepo } = await import('../../server/db/repo.js');
  const { bereidGraaf } = await import('./hmm-afstrepen.js');
  const src = createRepo(db instanceof DatabaseSync ? db : new DatabaseSync(db, { readOnly: true }));
  const hike = src.getHike(hikeId);
  const cps = src.listCheckpoints(hikeId).map((c) => ({ ...c, risico: risico?.get(c.seq) ?? null }));
  let G = null;
  try { const row = src.getHikeGraph(hikeId); if (row) G = bereidGraaf(JSON.parse(row.json), hike.route.map((p) => [p.lat, p.lon])); } catch { /* geen wegennet */ }
  return src.listTeams(hikeId).map((t) => {
    const fixes = src.listFixes({ hikeId, teamId: t.id });
    const r = achteraf({ cps, fixes, G, overrides: src.listOverrides(t.id), methode });
    return { teamId: t.id, ...r };
  });
}

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; }
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const res = await achterafUitDb({ db: arg('db'), hikeId: Number(arg('hike')), methode: arg('methode', 'm4') });
  console.log(JSON.stringify(res.map((t, i) => ({ team: i + 1, gehaald: t.oordeel.filter((o) => o.status === 'gehaald').length,
    handmatig: t.oordeel.filter((o) => o.handmatig).length, checkpoints: t.oordeel.length })), null, 1));
}
