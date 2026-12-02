// Handmatige tijdbediening, correcties en checkpoint-overrides (spec §4 "Handmatig corrigeren", §6b).
import { clockState, canApply } from '../logic/clock.js';
import { HttpError } from './hikeService.js';

const fail = (status, message) => { throw new HttpError(status, message); };
const TEAM_ACTIONS = ['start', 'pause', 'resume', 'stop'];
const ALL_ACTIONS = ['start', 'pause', 'resume'];
const STATUSES = ['pending', 'hit', 'skipped_open', 'skipped_approved', 'rejected'];
const MAX_DELTA_S = 24 * 3600;

export function createTimingService({ repo, realtime, tracking, now = Date.now }) {
  const teamOf = (id) => repo.getTeam(Number(id)) ?? fail(404, 'Niet gevonden');
  const hikeOf = (team) => repo.getHike(team.hikeId);
  const requireActive = (hike) => { if (hike?.status !== 'active') fail(409, 'Hike is niet actief'); };
  const requireStarted = (hike) => {
    if (hike?.status !== 'active' && hike?.status !== 'finished') fail(409, 'Correcties kunnen pas als de hike actief is');
  };
  // Zelfde payload als tracking: alleen clockState (geen correcties/totalMs) — gaat ook naar de team-room.
  const emitClock = (hikeId, teamId, t) => {
    const clock = clockState(repo.listClockEvents(teamId), t);
    realtime?.emitClock(hikeId, teamId, clock);
    return clock;
  };

  return {
    teamClock(teamId, action, by) {
      if (!TEAM_ACTIONS.includes(action)) fail(400, 'Onbekende klokactie');
      const team = teamOf(teamId);
      const hike = hikeOf(team);
      requireActive(hike);
      const t = now();
      repo.transaction(() => {
        const ok = canApply(repo.listClockEvents(team.id), action);
        if (!ok.ok) fail(409, ok.error);
        repo.insertClockEvent({ teamId: team.id, type: action, at: t, by });
        repo.log(hike.id, by, `clock.${action}`, { teamId: team.id }, t);
      });
      return { clock: emitClock(hike.id, team.id, t) };
    },

    hikeClock(hikeId, action, by) {
      if (!ALL_ACTIONS.includes(action)) fail(400, 'Onbekende klokactie');
      const hike = repo.getHike(Number(hikeId)) ?? fail(404, 'Niet gevonden');
      requireActive(hike);
      const t = now();
      const applied = [];
      repo.transaction(() => {
        for (const team of repo.listTeams(hike.id)) {
          if (!canApply(repo.listClockEvents(team.id), action).ok) continue;
          repo.insertClockEvent({ teamId: team.id, type: action, at: t, by });
          applied.push(team.id);
        }
        repo.log(hike.id, by, `clock.all.${action}`, { applied }, t);
      });
      for (const id of applied) emitClock(hike.id, id, t);
      return { applied };
    },

    addCorrection(teamId, body, by) {
      const team = teamOf(teamId);
      const hike = hikeOf(team);
      requireStarted(hike);
      const d = body?.deltaSeconds;
      if (typeof d !== 'number' || !Number.isFinite(d) || d === 0 || Math.abs(d) > MAX_DELTA_S) {
        fail(400, 'Correctie moet een tijd hebben');
      }
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 1 || reason.length > 200) fail(400, 'Reden is verplicht');
      const deltaMs = Math.round(d * 1000);
      if (deltaMs === 0) fail(400, 'Correctie moet een tijd hebben');
      const t = now();
      let id;
      repo.transaction(() => {
        id = repo.insertCorrection({ teamId: team.id, deltaMs, reason, by, at: t });
        repo.log(hike.id, by, 'correction.add', { teamId: team.id, correctionId: id, deltaMs, reason }, t);
      });
      emitClock(hike.id, team.id, t);
      return { id, teamId: team.id, deltaMs, reason, by, at: t };
    },

    deleteCorrection(id, by) {
      const c = repo.getCorrection(Number(id)) ?? fail(404, 'Niet gevonden');
      const team = teamOf(c.teamId);
      const hike = hikeOf(team);
      requireStarted(hike);
      const t = now();
      repo.transaction(() => {
        repo.deleteCorrection(c.id);
        repo.log(hike.id, by, 'correction.delete', { teamId: team.id, correctionId: c.id, deltaMs: c.deltaMs, reason: c.reason }, t);
      });
      emitClock(hike.id, team.id, t);
    },

    setOverride(teamId, seqParam, body, by) {
      const team = teamOf(teamId);
      const hike = hikeOf(team);
      if (hike?.status !== 'active' && hike?.status !== 'finished') fail(409, 'Hike is niet actief');
      const status = body?.status ?? null;
      if (status !== null && !STATUSES.includes(status)) fail(400, 'Ongeldige status');
      const seq = Number(seqParam);
      const cps = repo.listCheckpoints(hike.id);
      if (!Number.isInteger(seq) || !cps.some((c) => c.seq === seq)) fail(404, 'Niet gevonden');
      const t = now();
      repo.transaction(() => {
        if (status === null) repo.deleteOverride(team.id, seq);
        else repo.setOverride({ teamId: team.id, checkpointSeq: seq, status, by, at: t });
        repo.log(hike.id, by, 'override.set', { teamId: team.id, seq, status }, t);
      });
      const progress = tracking.progressOf(team, cps);
      realtime?.emitProgress(hike.id, { teamId: team.id, ...progress });
      return progress;
    },
  };
}
