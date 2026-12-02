// 5-minutenmelding (spec §6): periodiek per patrouille van de actieve hike alertDue toepassen.
// Dubbele meldingen na herstart voorkomen via de alerts-tabel (max n per referentie).
import { alertDue } from '../logic/alerts.js';
import { clockState } from '../logic/clock.js';
import { computeProgress, applyOverrides } from '../logic/progress.js';

export function createAlertLoop({ repo, realtime, now = Date.now, intervalMs = 5000 }) {
  let timer = null;

  function checkTeam(hike, team, cps, t) {
    const clockEvents = repo.listClockEvents(team.id);
    const hits = repo.listHits(team.id);
    const lastHitAt = hits.length ? Math.max(...hits.map((h) => h.at)) : null;
    const seqs = [...hits].sort((a, b) => a.at - b.at || a.id - b.id).map((h) => h.checkpointSeq);
    const ov = new Map(repo.listOverrides(team.id).map((o) => [o.checkpointSeq, o.status]));
    const statuses = applyOverrides(computeProgress(cps.length, seqs).statuses, ov);
    const lastCpHit = cps.length > 0 && statuses[cps.length - 1] === 'hit';
    const finished = clockState(clockEvents, t).status === 'finished' || lastCpHit;
    const alertMinutes = hike.settings.alertMinutes;
    const pre = alertDue({ clockEvents, lastHitAt, alreadySentForSinceRef: 0, now: t, alertMinutes, finished });
    if (!pre.due) return;
    let alert = null;
    repo.transaction(() => {
      const sent = repo.maxAlertN(team.id, pre.refAt);
      const { due, n, refAt } = alertDue({ clockEvents, lastHitAt, alreadySentForSinceRef: sent, now: t, alertMinutes, finished });
      if (!due) return;
      const id = repo.insertAlert({ teamId: team.id, refAt, n, createdAt: t });
      alert = { id, teamId: team.id, teamName: team.name, color: team.color, minutes: n * alertMinutes, createdAt: t };
    });
    if (alert) realtime?.emitAlert(hike.id, alert);
  }

  function tick() {
    const hike = repo.getActiveHike();
    if (!hike) return;
    const t = now();
    const cps = repo.listCheckpoints(hike.id);
    for (const team of repo.listTeams(hike.id)) {
      try { checkTeam(hike, team, cps, t); } catch (e) { console.error('alertLoop', e); }
    }
  }

  return {
    tick,
    start() { if (!timer) { timer = setInterval(tick, intervalMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
