// Handmatige tijdbediening, correcties en checkpoint-overrides (spec §4 "Handmatig corrigeren", §6b).
import { clockState, canApply, totalWithCorrections } from '../logic/clock.js';
import { HttpError, ARCHIVED_MSG } from './hikeService.js';
import { controleerVerplicht, verplichtePosten } from './postVerplicht.js';

const fail = (status, message) => { throw new HttpError(status, message); };
const TEAM_ACTIONS = ['start', 'pause', 'resume', 'stop'];
const ALL_ACTIONS = ['start', 'pause', 'resume', 'stop', 'undo_stop'];
// Alle-acties: in welke toestanden een actie geldt (strenger dan canApply: Hervat alle nooit op gefinishte teams).
const ALL_FROM = { start: ['not_started'], pause: ['running'], resume: ['paused'], stop: ['running', 'paused'] };
const SKIP_REASON = { not_started: 'niet gestart', running: 'loopt', paused: 'gepauzeerd', finished: 'gefinisht' };
const skipReason = (action, status) =>
  (action === 'start' && (status === 'running' || status === 'paused') ? 'al bezig' : SKIP_REASON[status] ?? status);
// Ronde 6 Taak 8: 'vrijgegeven' = verplichte post vrijgeven zonder bezoek (alleen op een verplichte post).
const STATUSES = ['pending', 'hit', 'skipped_open', 'skipped_approved', 'rejected', 'vrijgegeven'];
const MAX_DELTA_S = 24 * 3600;

export function createTimingService({ repo, realtime, tracking, postPauze = null, now = Date.now }) {
  const teamOf = (id) => repo.getTeam(Number(id)) ?? fail(404, 'Niet gevonden');
  const hikeOf = (team) => repo.getHike(team.hikeId);
  const requireActive = (hike) => { if (hike?.status !== 'active') fail(409, 'Hike is niet actief'); };
  const requireStarted = (hike) => {
    if (hike?.status === 'finished') fail(409, ARCHIVED_MSG); // Ronde 2 Taak 8: archief is alleen-lezen
    if (hike?.status !== 'active') fail(409, 'Correcties kunnen pas als de hike actief is');
  };
  // Zelfde payload als tracking: alleen clockState (geen correcties/totalMs) — gaat ook naar de team-room.
  // Correcties/totalMs alleen naar de hike-room ('totals'), nooit naar de team-room.
  const emitClock = (hikeId, teamId, t) => {
    const clock = clockState(repo.listClockEvents(teamId), t);
    realtime?.emitClock(hikeId, teamId, clock);
    const corrections = repo.listCorrections(teamId);
    realtime?.emitTotals?.(hikeId, { teamId, corrections, totalMs: totalWithCorrections(clock.elapsedMs, corrections) });
    postPauze?.sync(teamId, t); // Ronde 6 Taak 5: stop/finish/Hervat tijdens een postpauze sluit hem netjes
    return clock;
  };
  // Auto-events gebruiken de telefoon-ts (tot 60 s in de toekomst); een handmatig event moet niet
  // eerder liggen, anders sorteert replay() het ervóór en wordt het stil genegeerd.
  const eventTime = (events, t) => Math.max(t, ...events.map((e) => e.at)); // gelijke at: volgorde op id

  // Teams uit de laatste "Stop alle" (nog niet ongedaan gemaakt) waarvan díe stop nog het laatste klokevent is.
  // Een latere undo of hike-finish (of een heropening uit de tijd vóór Ronde 2 Taak 8) beëindigt de ongedaan-maakbaarheid.
  const ENDS_UNDO = ['clock.all.stop', 'clock.all.undo_stop', 'finish', 'reopen'];
  const undoableStop = (hikeId) => {
    const last = repo.listLog(hikeId).findLast((l) => ENDS_UNDO.includes(l.action));
    if (last?.action !== 'clock.all.stop') return { undo: [], changed: [] };
    const events = last.detail?.events ?? [];
    const isLast = ({ teamId, eventId }) => repo.listClockEvents(teamId).at(-1)?.id === eventId;
    return { undo: events.filter(isLast), changed: events.filter((e) => !isLast(e)) };
  };

  function klokDoorScan(team, type, by) {
    const hike = hikeOf(team);
    requireActive(hike);
    let t = now(), ok = true;
    repo.transaction(() => {
      const events = repo.listClockEvents(team.id);
      if (!canApply(events, type).ok) { ok = false; return; }
      t = eventTime(events, t);
      repo.insertClockEvent({ teamId: team.id, type, at: t, by });
      repo.log(hike.id, by, `clock.${type}`, { teamId: team.id, at: t, via: 'qr' }, t);
    });
    return ok ? { ok, at: t, clock: emitClock(hike.id, team.id, t) } : { ok };
  }

  return {
    teamClock(teamId, action, by) {
      if (!TEAM_ACTIONS.includes(action)) fail(400, 'Onbekende klokactie');
      const team = teamOf(teamId);
      const hike = hikeOf(team);
      requireActive(hike);
      let t = now();
      repo.transaction(() => {
        const events = repo.listClockEvents(team.id);
        const ok = canApply(events, action);
        if (!ok.ok) fail(409, ok.error);
        t = eventTime(events, t);
        repo.insertClockEvent({ teamId: team.id, type: action, at: t, by });
        repo.log(hike.id, by, `clock.${action}`, { teamId: team.id, at: t }, t);
      });
      return { clock: emitClock(hike.id, team.id, t) };
    },

    hikeClock(hikeId, action, by) {
      if (!ALL_ACTIONS.includes(action)) fail(400, 'Onbekende klokactie');
      const hike = repo.getHike(Number(hikeId)) ?? fail(404, 'Niet gevonden');
      requireActive(hike);
      const t = now();
      const applied = [], skipped = [], stopEvents = [], restored = {};
      let tMax = t;
      repo.transaction(() => {
        if (action === 'undo_stop') {
          const { undo, changed } = undoableStop(hike.id);
          if (!undo.length) fail(409, 'Niets om ongedaan te maken');
          // Zelfde pad als "Hervat na Stop" per team: een resume-event na de stop (tussentijd telt mee bij lopende teams).
          // Was het team gepauzeerd bij Stop alle, dan direct een pause op hetzelfde moment: weer gepauzeerd, tijd ongewijzigd.
          for (const { teamId, from } of undo) {
            const at = eventTime(repo.listClockEvents(teamId), t);
            tMax = Math.max(tMax, at);
            repo.insertClockEvent({ teamId, type: 'resume', at, by });
            if (from === 'paused') repo.insertClockEvent({ teamId, type: 'pause', at, by });
            applied.push(teamId);
            restored[teamId] = from === 'paused' ? 'paused' : 'running';
          }
          for (const { teamId } of changed) skipped.push({ teamId, reason: 'handmatig gewijzigd' });
          repo.log(hike.id, by, 'clock.all.undo_stop', { applied, restored }, t);
          return;
        }
        for (const team of repo.actieveTeams(hike.id)) {
          const events = repo.listClockEvents(team.id);
          const status = clockState(events, t).status;
          if (!ALL_FROM[action].includes(status) || !canApply(events, action).ok) {
            skipped.push({ teamId: team.id, reason: skipReason(action, status) });
            continue;
          }
          const at = eventTime(events, t);
          tMax = Math.max(tMax, at);
          const eventId = repo.insertClockEvent({ teamId: team.id, type: action, at, by });
          applied.push(team.id);
          stopEvents.push({ teamId: team.id, eventId, from: status });
        }
        repo.log(hike.id, by, `clock.all.${action}`, action === 'stop' ? { applied, events: stopEvents } : { applied }, t);
      });
      for (const id of applied) emitClock(hike.id, id, tMax);
      return action === 'undo_stop' ? { applied, skipped, restored } : { applied, skipped };
    },

    /**
     * Ronde 5 Taak 2 (I5, P5, P6): klok starten of stoppen door een QR-scan. Alleen via canApply; geweigerd → { ok: false }
     * en er verandert niets. `by` = 'qr' (patrouille) of de naam van de leiding.
     */
    startDoorScan: (team, by) => klokDoorScan(team, 'start', by),
    stopDoorScan: (team, by) => klokDoorScan(team, 'stop', by),

    /** Is er een "Stop alle" die nog ongedaan gemaakt kan worden? (zelfde regel als undo_stop) */
    canUndoStop: (hikeId) => undoableStop(Number(hikeId)).undo.length > 0,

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

    /**
     * Ronde 2 Taak 11: straftijd van een power-up als gewone correctie (leiding kan hem verwijderen), samen met
     * `insertExtra(correctionId)` (de aankoop) in één transactie. strafMin 0 = geen correctie.
     */
    addPowerupPenalty(team, { strafMin, naam, by }, insertExtra) {
      const hike = hikeOf(team);
      requireStarted(hike);
      const t = now();
      let result;
      repo.transaction(() => {
        let id = null;
        if (strafMin > 0) {
          const deltaMs = strafMin * 60_000, reason = `Power-up: ${naam}`;
          id = repo.insertCorrection({ teamId: team.id, deltaMs, reason, by, at: t });
          repo.log(hike.id, by, 'correction.add', { teamId: team.id, correctionId: id, deltaMs, reason }, t);
        }
        result = insertExtra(id, t);
      });
      if (strafMin > 0) emitClock(hike.id, team.id, t);
      return { at: t, result };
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
      if (hike?.status === 'finished') fail(409, ARCHIVED_MSG);
      if (hike?.status !== 'active') fail(409, 'Hike is niet actief');
      const status = body?.status ?? null;
      if (status !== null && !STATUSES.includes(status)) fail(400, 'Ongeldige status');
      const seq = Number(seqParam);
      const cps = repo.listCheckpoints(hike.id);
      if (!Number.isInteger(seq) || !cps.some((c) => c.seq === seq)) fail(404, 'Niet gevonden');
      if (status === 'vrijgegeven' && !verplichtePosten(cps).some((c) => c.seq === seq)) fail(400, 'Alleen een verplichte post kan vrijgegeven worden');
      const t = now();
      tracking.seedTechniques(team, hike, cps);
      repo.transaction(() => {
        if (status === null) repo.deleteOverride(team.id, seq);
        else repo.setOverride({ teamId: team.id, checkpointSeq: seq, status, by, at: t });
        repo.log(hike.id, by, 'override.set', { teamId: team.id, seq, status }, t);
      });
      const progress = tracking.progressOf(team, cps);
      realtime?.emitProgress(hike.id, { teamId: team.id, ...progress });
      tracking.emitNewTechniques(team, hike, cps);
      controleerVerplicht({ repo, realtime, teamId: team.id, t }); // Ronde 6 Taak 8: "Post bezocht" / "Vrijgeven" handelt de melding af
      return progress;
    },
  };
}
