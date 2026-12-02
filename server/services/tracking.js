// Locaties verwerken (spec §6, §6b): opslaan, afstrepen, automatisch starten/finishen, realtime pushen.
import { haversineM } from '../geo/geo.js';
import { computeProgress, applyOverrides, detectHits } from '../logic/progress.js';
import { clockState } from '../logic/clock.js';

export const MAX_FIXES = 500;
const FUTURE_SLACK_MS = 60_000;
const NO_CP_FINISH_MS = 10 * 60_000;

const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Valideert ruwe fixes; ongeldige vallen weg, ts wordt begrensd op now+60 s. */
export function cleanFixes(raw, nowMs) {
  const out = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    if (!f || typeof f !== 'object') continue;
    const { lat, lon, accuracy, ts } = f;
    if (!finite(lat) || lat < -90 || lat > 90 || !finite(lon) || lon < -180 || lon > 180) continue;
    if (!finite(accuracy) || accuracy < 0 || !finite(ts)) continue;
    out.push({ lat, lon, accuracy, ts: Math.min(ts, nowMs + FUTURE_SLACK_MS) });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

export function createTracking({ repo, realtime, now = Date.now }) {
  const lastHitOf = (teamId) => repo.listHits(teamId).reduce((m, h) => Math.max(m, h.checkpointSeq), -1);

  function progressOf(team, cps) {
    const hits = repo.listHits(team.id);
    const seqs = [...hits].sort((a, b) => a.at - b.at || a.id - b.id).map((h) => h.checkpointSeq);
    const { statuses } = computeProgress(cps.length, seqs);
    const ov = new Map(repo.listOverrides(team.id).map((o) => [o.checkpointSeq, o.status]));
    return { statuses: applyOverrides(statuses, ov), lastHitAt: hits.length ? Math.max(...hits.map((h) => h.at)) : null };
  }

  function ingestLeiding(user, fixes, t) {
    const hike = repo.getActiveHike();
    if (!hike) return { error: 'Er is geen actieve hike', status: 403 };
    if (fixes.length) {
      repo.insertFixes(fixes.map((f) => ({ ...f, hikeId: hike.id, leidingName: user.name, receivedAt: t })));
      const l = fixes.at(-1);
      realtime?.emitLocation(hike.id, { kind: 'leiding', id: user.name, name: user.name, color: null,
        lat: l.lat, lon: l.lon, accuracy: l.accuracy, ts: l.ts });
    }
    return { accepted: fixes.length };
  }

  function ingestTeam(user, fixes, t) {
    const team = repo.getTeam(user.teamId);
    const hike = team && repo.getHike(team.hikeId);
    if (!hike || hike.status !== 'active') return { error: 'Deze hike is niet actief', status: 403 };
    const s = hike.settings;
    const cps = repo.listCheckpoints(hike.id);
    const route = (hike.route ?? []).map(pt);
    const start = route[0], finish = route.at(-1);
    const half = 0.5 * (hike.routeLengthM ?? 0);

    let hitsChanged = false, clockChanged = false, accepted = [];
    repo.transaction(() => {
      let prev = repo.lastFix(team.id);
      accepted = prev ? fixes.filter((f) => f.ts > prev.ts) : fixes;
      if (!accepted.length) return;
      repo.insertFixes(accepted.map((f) => ({ ...f, hikeId: hike.id, teamId: team.id, receivedAt: t })));
      let lastHit = lastHitOf(team.id);
      const events = repo.listClockEvents(team.id);
      const cpBySeq = new Map(cps.map((c) => [c.seq, c]));
      for (const curr of accepted) {
        // Afstrepen ook vóór klokstart (patrouille kan het startpunt missen) — zie DECISIONS.
        for (const seq of detectHits({ prev, curr, checkpoints: cps, lastHit, radiusM: s.radiusM,
          lookahead: s.lookahead, maxAccuracyM: s.maxAccuracyM })) {
          repo.insertHit({ teamId: team.id, checkpointSeq: seq, at: curr.ts });
          lastHit = seq; hitsChanged = true;
        }
        const status = clockState(events, curr.ts).status;
        const good = curr.accuracy <= s.maxAccuracyM;
        if (status === 'not_started' && start && prev && good
          && haversineM(prev, start) <= s.radiusM && haversineM(curr, start) > s.radiusM) {
          const ev = { teamId: team.id, type: 'start', at: curr.ts, by: 'auto' };
          repo.insertClockEvent(ev); events.push(ev); clockChanged = true;
        } else if (status === 'running' && finish && good && haversineM(curr, finish) <= s.radiusM) {
          const lastCp = cpBySeq.get(lastHit);
          const enough = cps.length
            ? lastCp != null && (lastCp.routeDistanceM ?? 0) >= half
            : clockState(events, curr.ts).elapsedMs >= NO_CP_FINISH_MS;
          if (enough) {
            const ev = { teamId: team.id, type: 'stop', at: curr.ts, by: 'auto' };
            repo.insertClockEvent(ev); events.push(ev); clockChanged = true;
          }
        }
        prev = curr;
      }
      if (clockChanged) repo.log(hike.id, 'auto', 'clock.auto', { teamId: team.id }, t);
    });

    const clock = clockState(repo.listClockEvents(team.id), t);
    if (accepted.length) {
      const l = accepted.at(-1);
      realtime?.emitLocation(hike.id, { kind: 'team', id: team.id, name: team.name, color: team.color,
        lat: l.lat, lon: l.lon, accuracy: l.accuracy, ts: l.ts });
    }
    if (hitsChanged) realtime?.emitProgress(hike.id, { teamId: team.id, ...progressOf(team, cps) });
    if (clockChanged) realtime?.emitClock(hike.id, team.id, clock);
    return { accepted: accepted.length, clock };
  }

  return {
    progressOf,
    ingest(user, rawFixes) {
      const t = now();
      const fixes = cleanFixes(rawFixes, t);
      return user.role === 'team' ? ingestTeam(user, fixes, t) : ingestLeiding(user, fixes, t);
    },
  };
}
