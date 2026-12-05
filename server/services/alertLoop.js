// 5-minutenmelding (spec §6): periodiek per patrouille van de actieve hike alertDue toepassen.
// Dubbele meldingen na herstart voorkomen via de alerts-tabel (max n per referentie).
import { alertDue } from '../logic/alerts.js';
import { clockState } from '../logic/clock.js';
import { offRouteDue } from '../logic/offRoute.js';
import { routeIndex } from '../geo/route.js';
import { DEFAULT_SETTINGS } from '../db/repo.js';

const setting = (hike, k) => hike.settings?.[k] ?? DEFAULT_SETTINGS[k];

export function createAlertLoop({ repo, realtime, tracking, now = Date.now, intervalMs = 5000, startupGraceMs = 90000 }) {
  let timer = null;
  // Na een herstart eerst even niets melden (geen meldingsburst; patrouilles uploaden hun buffer eerst).
  const graceUntil = now() + startupGraceMs;
  let idxCache = { route: undefined, index: null };
  const indexFor = (hike) => {
    if (idxCache.route !== hike.route) idxCache = { route: hike.route, index: routeIndex(hike.route) };
    return idxCache.index;
  };

  function checkTeam(hike, team, cps, t) {
    const clockEvents = repo.listClockEvents(team.id);
    const { statuses, lastHitAt } = tracking.progressOf(team, cps);
    const lastCpHit = cps.length > 0 && statuses[cps.length - 1] === 'hit';
    const status = clockState(clockEvents, t).status;
    const finished = status === 'finished' || lastCpHit;
    // Buiten de route: alleen bij lopende klok, of (klok nog niet gestart) met minstens één hit; niet na finish/in pauze.
    if (!finished && (status === 'running' || (status === 'not_started' && lastHitAt != null))) {
      // Eigen try: een fout hier mag de geen-checkpointmelding hieronder niet overslaan (Eindreview).
      try { checkOffRoute(hike, team, t); } catch (e) { console.error('alertLoop offRoute', e); }
    }
    const alertMinutes = hike.settings.alertMinutes;
    const pre = alertDue({ clockEvents, lastHitAt, alreadySentForSinceRef: 0, now: t, alertMinutes, finished });
    if (!pre.due) return;
    let alert = null;
    repo.transaction(() => {
      const sent = repo.maxAlertN(team.id, pre.refAt);
      const { due, n, refAt } = alertDue({ clockEvents, lastHitAt, alreadySentForSinceRef: sent, now: t, alertMinutes, finished });
      if (!due) return;
      const id = repo.insertAlert({ teamId: team.id, refAt, n, createdAt: t });
      alert = { id, teamId: team.id, teamName: team.name, color: team.color, kind: 'no_checkpoint', minutes: n * alertMinutes, createdAt: t };
    });
    if (alert) realtime?.emitAlert(hike.id, alert);
  }

  function checkOffRoute(hike, team, t) {
    const index = indexFor(hike);
    if (!index || index.pts.length < 2) return;
    const args = { fixes: repo.listFixes({ hikeId: hike.id, teamId: team.id }).filter((f) => f.ts <= t), routeIndex: index, now: t,
      offRouteM: setting(hike, 'offRouteM'), offRouteMinutes: setting(hike, 'offRouteMinutes'), maxAccuracyM: setting(hike, 'maxAccuracyM') };
    const pre = offRouteDue({ ...args, alreadySent: 0 });
    if (!pre.due) return;
    let alert = null;
    repo.transaction(() => {
      const sent = repo.maxAlertN(team.id, pre.sinceAt, 'off_route');
      const { due, n, sinceAt } = offRouteDue({ ...args, alreadySent: sent });
      if (!due) return;
      const id = repo.insertAlert({ teamId: team.id, refAt: sinceAt, n, createdAt: t, kind: 'off_route' });
      alert = { id, teamId: team.id, teamName: team.name, color: team.color, kind: 'off_route',
        minutes: Math.floor((t - sinceAt) / 60000), createdAt: t };
    });
    if (alert) realtime?.emitAlert(hike.id, alert);
  }

  // Gooit nooit: een exceptie in een setInterval-callback zou het proces laten crashen.
  function tick() {
    try {
      const hike = repo.getActiveHike();
      if (!hike) return;
      const t = now();
      if (t < graceUntil) return;
      const cps = repo.listCheckpoints(hike.id);
      for (const team of repo.actieveTeams(hike.id)) {
        try { checkTeam(hike, team, cps, t); } catch (e) { console.error('alertLoop', e); }
      }
    } catch (e) { console.error('alertLoop', e); }
  }

  return {
    tick,
    start() { if (!timer) { timer = setInterval(tick, intervalMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
