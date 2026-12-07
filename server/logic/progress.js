// Pure checkpoint progress logic (spec §6). No DB, no clock, no input mutation.
import { haversineM, distPointSegmentM } from '../geo/geo.js';

/** nooitGoedkeuren: seqs (verplichte posten, Q6 beveiliging 6) die de regel van drie op rij nooit goedkeurt. */
export function computeProgress(checkpointCount, hitSeqs, nooitGoedkeuren = null) {
  const statuses = new Array(checkpointCount).fill('pending');
  let lastHit = -1;
  let streak = 0;
  for (const k of hitSeqs) {
    if (!Number.isInteger(k) || k < 0 || k >= checkpointCount || k <= lastHit) continue;
    if (k > lastHit + 1) {
      for (let i = 0; i < checkpointCount; i++) if (statuses[i] === 'skipped_open') statuses[i] = 'rejected';
      for (let i = lastHit + 1; i < k; i++) statuses[i] = 'skipped_open';
      streak = 1;
    } else {
      streak += 1;
    }
    statuses[k] = 'hit';
    lastHit = k;
    if (streak >= 3) {
      for (let i = 0; i < checkpointCount; i++) if (statuses[i] === 'skipped_open' && !nooitGoedkeuren?.has(i)) statuses[i] = 'skipped_approved';
    }
  }
  return { statuses, lastHit };
}

export function applyOverrides(statuses, overrides) {
  return statuses.map((s, i) => (overrides && overrides.has(i) ? overrides.get(i) : s));
}

/**
 * Sorteersleutel per hit (ronde 5 Taak 8). Live hits: at. Een voorstel-hit (bron 'voorstel') die later is dan de vroegste
 * hit met een hoger seq, sorteert 1 ms vóór die hit, zodat akkoord ook voor een late beoordeling telt; en nooit vóór de laatste live hit met een
 * lager seq (+1 ms), zodat akkoord geen eerder live gehaald checkpoint weghaalt. Het opgeslagen at blijft.
 */
export function hitSortKeys(hits) {
  return hits.map((h) => {
    if (h.bron !== 'voorstel') return h.at;
    let eerste = Infinity;
    for (const o of hits) if (o.checkpointSeq > h.checkpointSeq && o.at < eerste) eerste = o.at;
    let k = eerste < h.at ? eerste - 1 : h.at;
    // Ondergrens (eindreview I-1): nooit vóór de laatste live hit met een lager seq. Bij conflict wint de ondergrens.
    let laatste = -Infinity;
    for (const o of hits) if (o.bron !== 'voorstel' && o.checkpointSeq < h.checkpointSeq && o.at > laatste) laatste = o.at;
    if (laatste + 1 > k) k = laatste + 1;
    return k;
  });
}

/**
 * Statussen uit hits (op volgorde sleutel, dan seq bij voorstellen, dan id) en overrides [{checkpointSeq, status}].
 * Ronde 6 Taak 8 (J11, Q6): verplicht = Map<seq, bezochtOp|null> van de verplichte posten. Een verplichte post wordt nooit
 * vanzelf goedgekeurd; bezocht → 'hit'. Niet bezocht en niet vrijgegeven (override 'vrijgegeven') → elke live hit erna
 * wordt 'wacht_op_post' (niets weg; zodra de post bezocht is tellen ze weer, met hun eigen tijd). Override 'vrijgegeven'
 * verandert de status van de post zelf niet (hij telt niet als gehaald).
 */
export function statusesFrom({ count, hits: echteHits, overrides, verplicht = null }) {
  // Fixronde 1: een bezochte verplichte post zonder hit (QR, GPS-aanwezigheid, postleiding) telt als hit op zijn bezoekmoment,
  // zodat hij geen gat is voor drie-op-rij; met bron 'voorstel' plaatst hitSortKeys hem tussen zijn buren (ook bij een late scan).
  const hits = verplicht?.size ? [...echteHits, ...[...verplicht].filter(([p, at]) => at != null && !echteHits.some((h) => h.checkpointSeq === p))
    .map(([p, at]) => ({ id: -1, checkpointSeq: p, at, bron: 'voorstel' }))] : echteHits;
  const keys = hitSortKeys(hits);
  const seqs = hits.map((h, i) => ({ h, k: keys[i] }))
    .sort((a, b) => a.k - b.k
      || (a.h.bron === 'voorstel' && b.h.bron === 'voorstel' ? a.h.checkpointSeq - b.h.checkpointSeq : 0)
      || a.h.at - b.h.at || a.h.id - b.h.id)
    .map((x) => x.h.checkpointSeq);
  const ov = new Map(overrides.filter((o) => o.status !== 'vrijgegeven').map((o) => [o.checkpointSeq, o.status]));
  const st = applyOverrides(computeProgress(count, seqs, verplicht?.size ? new Set(verplicht.keys()) : null).statuses, ov);
  if (!verplicht?.size) return st;
  const vrij = new Set(overrides.filter((o) => o.status === 'vrijgegeven').map((o) => o.checkpointSeq));
  // Fixronde 1: één blokkade (eerste open verplichte post) geldt voor alles erna, ook voor een later bezochte post.
  let blok = null;
  for (const [p, bezocht] of [...verplicht].sort((a, b) => a[0] - b[0])) {
    if (p < 0 || p >= count) continue;
    if (bezocht == null && !vrij.has(p)) { blok = p; break; }
  }
  if (blok != null) for (let i = blok + 1; i < count; i++) if (st[i] === 'hit' && !ov.has(i)) st[i] = 'wacht_op_post';
  return st;
}

/**
 * Ronde 5 Taak 8 (I16): bron per checkpoint (index = seq) voor het label in leidingschermen: de bron van de hit
 * als de status 'hit' is, er geen override op staat en er geen live hit op dat seq is; anders null.
 */
export function bronnenVan(statuses, hits, overrides) {
  const ov = new Set(overrides.map((o) => o.checkpointSeq));
  const live = new Set(hits.filter((h) => !h.bron).map((h) => h.checkpointSeq));
  const bron = new Map(hits.filter((h) => h.bron).map((h) => [h.checkpointSeq, h.bron]));
  return statuses.map((s, i) => (s === 'hit' && !ov.has(i) && !live.has(i) ? bron.get(i) ?? null : null));
}

// R15: routevoortgang-poort. Een checkpoint mag alleen gehaald worden als de afstand langs de route
// sinds het laatst gehaalde checkpoint haalbaar is: Δroute ≤ MAX_SPEED_MPS × Δt + PROGRESS_SLACK_M.
export const MAX_SPEED_MPS = 3;
export const PROGRESS_SLACK_M = 75;

/** Poort vóór de eerste hit: refDist 0, reftijd refAt. Zonder reftijd of routeDistanceM: geen poort. */
export function progressAllowed(cp, { lastHitDistanceM, lastHitAt, refAt, lastHit, ts,
  maxSpeedMps = MAX_SPEED_MPS, progressSlackM = PROGRESS_SLACK_M }) {
  const refTime = lastHit >= 0 ? lastHitAt : refAt;
  if (refTime == null || cp.routeDistanceM == null || !Number.isFinite(ts)) return true;
  const refDist = lastHit >= 0 ? (lastHitDistanceM ?? 0) : 0;
  return cp.routeDistanceM - refDist <= maxSpeedMps * Math.max(0, ts - refTime) / 1000 + progressSlackM;
}

export const PROGRESS_WINDOW_M = 40;

/** R17: checkpoint ligt binnen het voortgangsvenster [min(Pprev,Pcurr) − W, max(Pprev,Pcurr) + W]. */
export function inProgressWindow(cp, { progressPrev, progressCurr, progressWindowM = PROGRESS_WINDOW_M }) {
  if (cp.routeDistanceM == null) return true;
  const a = progressPrev ?? progressCurr;
  return cp.routeDistanceM >= Math.min(a, progressCurr) - progressWindowM
    && cp.routeDistanceM <= Math.max(a, progressCurr) + progressWindowM;
}

/**
 * Afstrepen (spec §6). Optioneel:
 * - progressCurr (gematchte routevoortgang van curr, R17) → vensterregel, geen tijdpoort;
 *   progressCurr null/undefined (geen routematch) → tijdpoort R15 als terugval.
 * - cp.hitRadiusM overschrijft radiusM per checkpoint (rotondes).
 * - straalExtra(a) (na ronde 3, gpsAdaptief): extra straal bovenop radiusM/hitRadiusM, ALLEEN voor een gematchte fix
 *   (vensterregel); de tijdpoort-terugval houdt de vaste straal. Bij een segment prev→curr de nauwkeurigheid geïnterpoleerd
 *   op het punt van het segment dat het dichtst bij het checkpoint ligt. Standaard null (exact het oude gedrag).
 */
export function detectHits({ prev, curr, checkpoints, lastHit, radiusM, lookahead, maxAccuracyM,
  lastHitDistanceM, lastHitAt, refAt, maxSpeedMps, progressSlackM, progressPrev, progressCurr, progressWindowM,
  lookaheadBase = lastHit, straalExtra = null }) {
  if (!curr || curr.accuracy > maxAccuracyM) return [];
  const win = progressCurr != null ? { progressPrev, progressCurr, progressWindowM } : null;
  const gate = { lastHitDistanceM, lastHitAt, refAt, lastHit, ts: curr.ts, maxSpeedMps, progressSlackM };
  const usePrev = prev != null && !(prev.accuracy > maxAccuracyM);
  const extraOp = straalExtra && win ? straalExtra : null;
  const inRange = new Set();
  for (const cp of checkpoints) {
    if (cp.seq <= lastHit || cp.seq > Math.max(lastHit, lookaheadBase) + lookahead) continue;
    if (win ? !inProgressWindow(cp, win) : !progressAllowed(cp, gate)) continue;
    const seg = usePrev ? distPointSegmentM(cp, prev, curr) : null;
    const d = seg ? seg.dist : haversineM(cp, curr);
    const extra = extraOp ? extraOp(seg ? (1 - seg.t) * (prev.accuracy ?? curr.accuracy) + seg.t * curr.accuracy : curr.accuracy) : 0;
    if (d <= (cp.hitRadiusM ?? radiusM) + extra) inRange.add(cp.seq);
  }
  if (inRange.size === 0) return [];
  const out = [];
  const first = Math.min(...inRange);
  // Checkpoints die langs de route binnen radiusM vóór het eerste geraakte liggen (bv. rotondemiddelpunt
  // vlak voor de uitgang) tellen mee: die kunnen niet zinvol overgeslagen worden.
  const bySeq = new Map(checkpoints.map((c) => [c.seq, c]));
  const fd = bySeq.get(first)?.routeDistanceM;
  const before = [];
  for (let s = first - 1; s > lastHit && fd != null; s--) {
    const c = bySeq.get(s);
    if (c?.routeDistanceM == null || fd - c.routeDistanceM > radiusM) break;
    before.unshift(s);
  }
  out.push(...before);
  for (let s = first; inRange.has(s); s++) out.push(s);
  return out;
}
