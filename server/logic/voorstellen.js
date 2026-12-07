// Ronde 5 Taak 6 (I10, P9): voorstellen na de hike. Methode m1 (Kalman-smoother, RTS) OVERGENOMEN uit het prototype
// scripts/onderzoek/achteraf.js (ronde 4 taak 9), met dezelfde parameters en dezelfde volgorde van rekenen; niet herschreven.
// test/voorstellen.gelijk.test.js bewaakt dat m1Passages exact dezelfde hits geeft als achteraf(...).methodes.m1 op de bank.
import { dropJumps } from './distance.js';

export const M1 = Object.freeze({ MAX_ACC_M: 50, GAP_S: 120, R_M: 15, UIT_M: 30, Q: 0.3, ACC_SIGMA: 0.7, MIN_ACC_M: 3 });
/** Knop "Alles met kans ≥ 90 % overnemen" (P10, cK+). */
export const BULK_KANS = 0.9;
/** Ronde 6 Taak 2: instelbare drempel (procent, geheel getal 50–99); BULK_KANS is alleen de standaard. */
export const STANDAARD_DREMPEL = 90;
export const geldigeDrempel = (d) => Number.isInteger(d) && d >= 50 && d <= 99;
export const DREMPEL_MSG = 'Drempel moet tussen 50 en 99 % liggen';
/** "zonder": geen bruikbare fix binnen GEEN_M van het checkpoint en een gat over het checkpoint → "geen gegevens". */
export const GEEN_M = 60;
/** locaties rond de passage: bruikbare fixes ≤ ROND_M van het checkpoint, binnen GAP_S rond het moment van passeren. */
export const ROND_M = 30;
const M = 111_195;

/** Standaardnormale verdelingsfunctie (zoals m1 de kans berekent). */
export const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x) { // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}

function puntTotStuk(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return { d: Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by), t };
}

/** Bruikbare fixes: nauwkeurigheid ≤ MAX_ACC_M, gesorteerd, sprongen eruit (dropJumps, zoals de server). */
export function bruikbaar(fixes, P = M1) {
  return dropJumps(fixes.filter((f) => typeof f.accuracy === 'number' && f.accuracy <= P.MAX_ACC_M).sort((a, b) => a.ts - b.ts));
}

/** Checkpoints → groepen op dezelfde plek (≤ 1 m); elke passage streept het laagste open volgnummer af. */
function groepen(cps, xy) {
  const gs = [];
  for (const c of [...cps].sort((a, b) => a.seq - b.seq)) {
    const q = xy(c.lat, c.lon);
    const g = gs.find((x) => Math.hypot(x.q.x - q.x, x.q.y - q.y) <= 1);
    if (g) g.seqs.push(c.seq); else gs.push({ q, seqs: [c.seq] });
  }
  return gs;
}

/**
 * Ronde 6 Taak 4: de filterstap van m1 (één as, toestand [positie, snelheid], P = [Pxx, Pxv, Pvx, Pvv]) als export, zodat
 * de aanwezigheid bij een post (logic/postAanwezig.js) exact hetzelfde filter gebruikt. rts1 rekent er ongewijzigd mee.
 * Begin: x = [z, 0], P = [r, 0, 0, 4].
 */
export function kalmanVoorspel(x, P, dt, q) {
  const nx = [x[0] + dt * x[1], x[1]];
  const [a, b, , d] = P;
  const nP = [a + 2 * dt * b + dt * dt * d + (q * dt ** 3) / 3, b + dt * d + (q * dt * dt) / 2, 0, d + q * dt];
  nP[2] = nP[1];
  return { x: nx, P: nP };
}
export function kalmanBijwerk(x, P, z, r) {
  const S = P[0] + r, K0 = P[0] / S, K1 = P[2] / S, y = z - x[0];
  return { x: [x[0] + K0 * y, x[1] + K1 * y], P: [(1 - K0) * P[0], (1 - K0) * P[1], P[2] - K1 * P[0], P[3] - K1 * P[1]] };
}

function rts1(zs, ts, rs, q) {
  const n = zs.length, xf = [], Pf = [], xp = [], Pp = [];
  let x = [zs[0], 0], P = [rs[0], 0, 0, 4];
  for (let k = 0; k < n; k++) {
    if (k > 0) ({ x, P } = kalmanVoorspel(x, P, (ts[k] - ts[k - 1]) / 1000, q));
    xp.push(x); Pp.push(P);
    ({ x, P } = kalmanBijwerk(x, P, zs[k], rs[k]));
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

/** Vloeiend spoor: [[{ x, y, ts, sig }]] per stuk (gaten > GAP_S breken het spoor). */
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

function m1(gs, pts, P) {
  const hits = [];
  for (const st of smooth(pts, P)) {
    for (const g of gs) g.binnen = null;
    for (let k = 0; k < st.length; k++) {
      const a = st[Math.max(0, k - 1)], b = st[k];
      for (const g of gs) {
        const { d, t } = puntTotStuk(g.q, a, b);
        const sig = a.sig + t * (b.sig - a.sig), at = Math.round(a.ts + t * (b.ts - a.ts));
        const kans = Phi((P.R_M - d) / Math.max(sig, 0.5));
        if (g.binnen) { if (d < g.binnen.d) Object.assign(g.binnen, { d, kans, at }); if (Math.hypot(b.x - g.q.x, b.y - g.q.y) > P.UIT_M) g.binnen = null; }
        else if (d <= P.R_M && g.open.length) { const h = { seq: g.open.shift(), d, kans, at }; hits.push(h); g.binnen = h; }
      }
    }
  }
  return hits;
}

/** Lokaal vlak (zelfde projectie als het prototype: lat0 van het eerste checkpoint). */
function vlak(cps, fixes) {
  const lat0 = cps[0]?.lat ?? fixes[0]?.lat ?? 52, k = Math.cos((lat0 * Math.PI) / 180);
  return (lat, lon) => ({ x: lon * k * M, y: lat * M });
}

/**
 * Passages volgens m1. cps: [{ seq, lat, lon }], fixes: [{ lat, lon, accuracy, ts }].
 * → [{ seq, at, kans, afstandM, locaties }] in volgorde van passeren (zelfde volgorde als achteraf().methodes.m1.hits).
 */
export function m1Passages({ cps, fixes, P = M1, alleenSeq = null }) {
  const xy = vlak(cps, fixes);
  const pts = bruikbaar(fixes, P).map((f) => ({ ...xy(f.lat, f.lon), ts: f.ts, acc: Math.max(P.MIN_ACC_M, f.accuracy) }));
  if (!pts.length) return [];
  // alleenSeq (Ronde 6 Taak 8): alleen de groep van dat checkpoint; groepen rekenen los van elkaar, dus dezelfde uitkomst.
  const gs = groepen(cps, xy).filter((g) => alleenSeq == null || g.seqs.includes(alleenSeq)).map((g) => ({ ...g, open: [...g.seqs] }));
  const bySeq = new Map(cps.map((c) => [c.seq, xy(c.lat, c.lon)]));
  return m1(gs, pts, P).map((h) => {
    const q = bySeq.get(h.seq);
    const locaties = pts.filter((p) => Math.abs(p.ts - h.at) <= P.GAP_S * 1000 && Math.hypot(p.x - q.x, p.y - q.y) <= ROND_M).length;
    return { seq: h.seq, at: h.at, kans: h.kans, afstandM: h.d, locaties };
  });
}

/**
 * Voorstellen voor één patrouille (alleen toevoegen, P9). hits: [{ checkpointSeq }], overrides: [{ checkpointSeq }].
 * Alleen fixes binnen het klokvenster [klokVan, klokTot]. Checkpoints met een hit of handmatige keuze krijgen niets.
 * zonder: niet-gehaalde checkpoints zonder voorstel, met reden 'geen_gegevens' (geen bruikbare fix ≤ 60 m en een gat over het
 * checkpoint, of helemaal geen bruikbare fixes) of 'ver_weg'; dichtstbijM = kleinste afstand van het fixspoor (lijnstukken).
 */
export function voorstellenVoorTeam({ cps, fixes, hits = [], overrides = [], klokVan = -Infinity, klokTot = Infinity, P = M1 }) {
  const binnen = fixes.filter((f) => f.ts >= klokVan && f.ts <= klokTot);
  const bezet = new Set([...hits, ...overrides].map((h) => h.checkpointSeq));
  const passages = m1Passages({ cps, fixes: binnen, P });
  const voorstellen = passages.filter((p) => !bezet.has(p.seq));
  const metVoorstel = new Set(voorstellen.map((v) => v.seq));
  const xy = vlak(cps, binnen);
  const pts = bruikbaar(binnen, P).map((f) => ({ ...xy(f.lat, f.lon), ts: f.ts }));
  const zonder = [];
  for (const c of [...cps].sort((a, b) => a.seq - b.seq)) {
    if (bezet.has(c.seq) || metVoorstel.has(c.seq)) continue;
    if (!pts.length) { zonder.push({ seq: c.seq, reden: 'geen_gegevens', dichtstbijM: null }); continue; }
    const q = xy(c.lat, c.lon);
    let dicht = Infinity, fixDicht = Infinity, gatErover = false;
    for (let k = 0; k < pts.length; k++) {
      fixDicht = Math.min(fixDicht, Math.hypot(pts[k].x - q.x, pts[k].y - q.y));
      const a = pts[Math.max(0, k - 1)], b = pts[k];
      const { d } = puntTotStuk(q, a, b);
      dicht = Math.min(dicht, d);
      if (k > 0 && b.ts - a.ts > P.GAP_S * 1000 && d <= GEEN_M) gatErover = true;
    }
    const reden = fixDicht > GEEN_M && gatErover ? 'geen_gegevens' : 'ver_weg';
    zonder.push({ seq: c.seq, reden, dichtstbijM: Math.round(dicht * 10) / 10 });
  }
  return { voorstellen, zonder };
}

/**
 * Ronde 6 Taak 8: live postvoorstel — m1 op de fixes tot nu toe (binnen het klokvenster), alleen voor checkpoint seq.
 * Zelfde rekenweg als voorstellenVoorTeam, dus dezelfde kans als achteraf op dezelfde fixes. → { seq, at, kans, afstandM, locaties } | null.
 */
export function postVoorstel({ cps, fixes, seq, klokVan = -Infinity, klokTot = Infinity, P = M1 }) {
  const binnen = fixes.filter((f) => f.ts >= klokVan && f.ts <= klokTot);
  return m1Passages({ cps, fixes: binnen, P, alleenSeq: seq }).find((p) => p.seq === seq) ?? null;
}

const komma = (x) => String(x).replace('.', ',');
/** Eén regel voor leiding, bv. "kans 94 %, 3 locaties rond de passage, dichtstbij 8 m". */
export function uitlegTekst({ kans, locaties, afstandM }) {
  const loc = locaties === 1 ? '1 locatie' : `${locaties ?? 0} locaties`;
  const d = afstandM == null ? '' : `, dichtstbij ${komma(afstandM < 10 ? Math.round(afstandM * 10) / 10 : Math.round(afstandM))} m`;
  return `kans ${Math.round(kans * 100)} %, ${loc} rond de passage${d}`;
}
