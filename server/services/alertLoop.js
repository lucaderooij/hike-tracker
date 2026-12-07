// 5-minutenmelding (spec §6): periodiek per patrouille van de actieve hike alertDue toepassen.
// Dubbele meldingen na herstart voorkomen via de alerts-tabel (max n per referentie).
import { alertDue } from '../logic/alerts.js';
import { clockState } from '../logic/clock.js';
import { offRouteDue } from '../logic/offRoute.js';
import { routeStatus } from '../logic/adaptief.js';
import { routeIndex, distToRouteM } from '../geo/route.js';
import { DEFAULT_SETTINGS } from '../db/repo.js';
import { effectieveInstellingen } from '../config.js';
import { laatstePostpauze } from './postPauze.js';

const setting = (hike, k) => hike.settings?.[k] ?? DEFAULT_SETTINGS[k];

export function createAlertLoop({ repo, realtime, tracking, postPauze = null, now = Date.now, intervalMs = 5000, startupGraceMs = 90000 }) {
  let timer = null;
  // Na een herstart eerst even niets melden (geen meldingsburst; patrouilles uploaden hun buffer eerst).
  const graceUntil = now() + startupGraceMs;
  let idxCache = { route: undefined, index: null };
  // Taak 16: sleutel op de inhoud van de route (getHike geeft elke keer een nieuwe array), zodat de index per tick
  // niet opnieuw wordt opgebouwd en de buiten-de-route-onthouding hieronder geldig blijft.
  const indexFor = (hike) => {
    const key = `${hike.id}:${JSON.stringify(hike.route ?? null)}`;
    if (idxCache.route !== key) idxCache = { route: key, index: routeIndex(hike.route) };
    return idxCache.index;
  };

  function checkTeam(hike, team, cps, t, index) {
    // Ronde 6 Taak 5: maximale posttijd, waarschuwing en de melding na 30 min (eigen try: mag de rest niet overslaan).
    try { postPauze?.tick(hike, team, t); } catch (e) { console.error('alertLoop postPauze', e); }
    const clockEvents = repo.listClockEvents(team.id);
    const { statuses, lastHitAt } = tracking.progressOf(team, cps);
    const lastCpHit = cps.length > 0 && statuses[cps.length - 1] === 'hit';
    const status = clockState(clockEvents, t).status;
    const finished = status === 'finished' || lastCpHit;
    // Buiten de route: alleen bij lopende klok, of (klok nog niet gestart) met minstens één hit; niet na finish/in pauze.
    if (!finished && (status === 'running' || (status === 'not_started' && lastHitAt != null))) {
      // Eigen try: een fout hier mag de geen-checkpointmelding hieronder niet overslaan (Eindreview).
      try { checkOffRoute(hike, team, t, index); } catch (e) { console.error('alertLoop offRoute', e); }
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

  // Ronde 2 Taak 16 (100+ patrouilles): offRouteDue kijkt van achter naar voren tot de laatste nauwkeurige fix binnen
  // offRouteM; alles daarvóór doet niet mee. Per team onthouden we die fix (ts) en lezen we daarna alleen fixes vanaf die ts.
  // Fixes worden alleen achteraan toegevoegd (ingest neemt alleen ts > laatste fix), dus de uitkomst is gelijk aan alles lezen.
  // Sleutel: route-index + instellingen; verandert er iets, dan weer alles lezen.
  const opRoute = new Map(); // teamId -> { index, offRouteM, maxAccuracyM, ts }
  function checkOffRoute(hike, team, t, index = indexFor(hike)) {
    if (!index || index.pts.length < 2) return;
    const offRouteM = setting(hike, 'offRouteM'), maxAccuracyM = setting(hike, 'maxAccuracyM');
    const gpsAdaptief = effectieveInstellingen(hike.settings)?.gpsAdaptief === true; // Ronde 4 Taak 12: alleen met de vlag
    const c = opRoute.get(team.id);
    const geldig = c && c.index === index && c.offRouteM === offRouteM && c.maxAccuracyM === maxAccuracyM && c.gpsAdaptief === gpsAdaptief;
    // Ronde 6 Taak 5 (Q8): fixes tot het einde van de laatste postpauze tellen niet mee (geen routeminuten tijdens een postpauze).
    const pp = laatstePostpauze(repo.listClockEvents(team.id));
    const grens = pp ? (pp.eind ?? Infinity) : -Infinity;
    const fixes = repo.listFixes({ hikeId: hike.id, teamId: team.id, ...(geldig && { since: c.ts }) }).filter((f) => f.ts <= t && f.ts > grens);
    for (let i = fixes.length - 1; i >= 0; i--) {
      const f = fixes[i];
      if (f.accuracy != null && f.accuracy > maxAccuracyM) continue;
      if (routeStatus(distToRouteM(index, f), f.accuracy, { offRouteM, gpsAdaptief }) === 'op') {
        opRoute.set(team.id, { index, offRouteM, maxAccuracyM, gpsAdaptief, ts: f.ts }); break;
      }
    }
    const args = { fixes, routeIndex: index, now: t,
      offRouteM, offRouteMinutes: setting(hike, 'offRouteMinutes'), maxAccuracyM, gpsAdaptief };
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
      if (!hike) { opRoute.clear(); return; }
      const t = now();
      if (t < graceUntil) return;
      const cps = repo.listCheckpoints(hike.id);
      // fix 1: route-index één keer per tick; onthouden fixes van teams die niet meer meedoen opruimen.
      const index = indexFor(hike);
      const teams = repo.actieveTeams(hike.id);
      const ids = new Set(teams.map((x) => x.id));
      for (const id of opRoute.keys()) if (!ids.has(id)) opRoute.delete(id);
      for (const team of teams) {
        try { checkTeam(hike, team, cps, t, index); } catch (e) { console.error('alertLoop', e); }
      }
    } catch (e) { console.error('alertLoop', e); }
  }

  return {
    tick,
    start() { if (!timer) { timer = setInterval(tick, intervalMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
