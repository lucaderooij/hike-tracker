// Pure checkpoint progress logic (spec §6). No DB, no clock, no input mutation.
import { haversineM, distPointSegmentM } from '../geo/geo.js';

export function computeProgress(checkpointCount, hitSeqs) {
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
      for (let i = 0; i < checkpointCount; i++) if (statuses[i] === 'skipped_open') statuses[i] = 'skipped_approved';
    }
  }
  return { statuses, lastHit };
}

export function applyOverrides(statuses, overrides) {
  return statuses.map((s, i) => (overrides && overrides.has(i) ? overrides.get(i) : s));
}

export function detectHits({ prev, curr, checkpoints, lastHit, radiusM, lookahead, maxAccuracyM }) {
  if (!curr || curr.accuracy > maxAccuracyM) return [];
  const usePrev = prev != null && !(prev.accuracy > maxAccuracyM);
  const inRange = new Set();
  for (const cp of checkpoints) {
    if (cp.seq <= lastHit || cp.seq > lastHit + lookahead) continue;
    const d = usePrev ? distPointSegmentM(cp, prev, curr).dist : haversineM(cp, curr);
    if (d <= radiusM) inRange.add(cp.seq);
  }
  if (inRange.size === 0) return [];
  const out = [];
  for (let s = Math.min(...inRange); inRange.has(s); s++) out.push(s);
  return out;
}
