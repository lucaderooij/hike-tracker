// Locaties verwerken (spec §6, §6b): opslaan, afstrepen, automatisch starten/finishen, realtime pushen.
import { haversineM } from '../geo/geo.js';
import { computeProgress, applyOverrides, detectHits } from '../logic/progress.js';
import { clockState } from '../logic/clock.js';
import { DEFAULT_SETTINGS } from '../db/repo.js';

export const MAX_FIXES = 500;
const FUTURE_SLACK_MS = 60_000;
const NO_CP_FINISH_MS = 10 * 60_000;
const MAX_AGE_MS = 24 * 3_600_000;

const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Valideert ruwe fixes; ongeldige (ook ouder dan 24 u) vallen weg, ts wordt begrensd op now+60 s. */
export function cleanFixes(raw, nowMs) {
  const out = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    if (!f || typeof f !== 'object') continue;
    const { lat, lon, accuracy, ts } = f;
    if (!finite(lat) || lat < -90 || lat > 90 || !finite(lon) || lon < -180 || lon > 180) continue;
    if (!finite(accuracy) || accuracy < 0 || !finite(ts) || ts < nowMs - MAX_AGE_MS) continue;
    out.push({ lat, lon, accuracy, ts: Math.min(ts, nowMs + FUTURE_SLACK_MS) });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Tijdstip van de laatste 'resume' die een stop herriep (klok was finished), anders null. */
function resumeAfterStopAt(events) {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  let at = null;
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.type === 'resume' && clockState(sorted.slice(0, i), e.at).status === 'finished') at = e.at;
  }
  return at;
}

export function createTracking({ repo, realtime, now = Date.now }) {
  const storedOutsideFinish = (teamId, s, since, finish) => !finish || repo.listFixes({ hikeId: repo.getTeam(teamId).hikeId, teamId, since })
    .some((f) => f.accuracy <= s.maxAccuracyM && haversineM(f, finish) > s.radiusM);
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
      const events = repo.listClockEvents(team.id);
      const cpBySeq = new Map(cps.map((c) => [c.seq, c]));
      const isGood = (f) => f.accuracy <= s.maxAccuracyM;
      const inFinish = (f) => finish && haversineM(f, finish) <= s.radiusM;
      // Laatste nauwkeurige opgeslagen fix (vóór deze batch): start/finish kijken alleen naar nauwkeurige fixes.
      let prevGood = prev ? repo.lastGoodFix(team.id, s.maxAccuracyM) : null;
      // Na Hervat-na-Stop pas weer auto-finish na een nauwkeurige fix buiten de finishcirkel.
      const resumeAt = resumeAfterStopAt(events);
      let finishArmed = resumeAt == null || storedOutsideFinish(team.id, s, resumeAt, finish);
      // R15-referentie: tijd van laatste hit, anders klokstart, anders eerste nauwkeurige fix.
      const storedHits = repo.listHits(team.id);
      let lastHitAt = storedHits.length ? Math.max(...storedHits.map((h) => h.at)) : null;
      let refAt = clockState(events, t).startedAt
        ?? repo.listFixes({ hikeId: hike.id, teamId: team.id }).find(isGood)?.ts ?? null;
      repo.insertFixes(accepted.map((f) => ({ ...f, hikeId: hike.id, teamId: team.id, receivedAt: t })));
      let lastHit = lastHitOf(team.id);
      for (const curr of accepted) {
        // Afstrepen ook vóór klokstart (patrouille kan het startpunt missen) — zie DECISIONS.
        if (refAt == null && isGood(curr)) refAt = curr.ts;
        for (const seq of detectHits({ prev, curr, checkpoints: cps, lastHit, radiusM: s.radiusM,
          lookahead: s.lookahead, maxAccuracyM: s.maxAccuracyM,
          lastHitDistanceM: cpBySeq.get(lastHit)?.routeDistanceM ?? 0, lastHitAt, refAt,
          maxSpeedMps: s.maxSpeedMps ?? DEFAULT_SETTINGS.maxSpeedMps,
          progressSlackM: s.progressSlackM ?? DEFAULT_SETTINGS.progressSlackM })) {
          repo.insertHit({ teamId: team.id, checkpointSeq: seq, at: curr.ts });
          lastHit = seq; lastHitAt = curr.ts; hitsChanged = true;
        }
        const status = clockState(events, curr.ts).status;
        const good = isGood(curr);
        const record = (type) => {
          const ev = { teamId: team.id, type, at: curr.ts, by: 'auto' };
          repo.insertClockEvent(ev); events.push(ev); clockChanged = true;
          repo.log(hike.id, 'auto', `clock.${type}`, { teamId: team.id, type, at: curr.ts }, t);
        };
        if (good && !inFinish(curr)) finishArmed = true;
        if (status === 'not_started' && start && prevGood && good
          && haversineM(prevGood, start) <= s.radiusM && haversineM(curr, start) > s.radiusM) {
          record('start');
        } else if (status === 'running' && finishArmed && good && inFinish(curr)) {
          const lastCp = cpBySeq.get(lastHit);
          const enough = cps.length
            ? lastCp != null && (lastCp.routeDistanceM ?? 0) >= half
            : clockState(events, curr.ts).elapsedMs >= NO_CP_FINISH_MS;
          if (enough) record('stop');
        }
        prev = curr;
        if (good) prevGood = curr;
      }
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
