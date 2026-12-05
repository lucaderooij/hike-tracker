// Ronde 2 Taak 11 (F13, K7): power-ups kopen voor straftijd. POST /api/patrol/powerups/:soort (teamtoken, Idempotency-Key).
// Volgorde: weigeren zonder straf → antwoord berekenen → pas dan (in één transactie) aankoop + correctie opslaan.
import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { clockState } from '../logic/clock.js';
import { routeIndex } from '../geo/route.js';
import { SOORTEN, POWERUP_NAMEN, COOLDOWN_MS, FIX_MAX_AGE_MS, powerupSettings, opRoute, welkKruispunt, terugNaarLaatste }
  from '../logic/powerups.js';
import { createTimingService } from '../services/timingService.js';
import { handle } from './hikes.js';
import { DEFAULT_SETTINGS } from '../db/repo.js';
import { HttpError } from '../services/hikeService.js';

const fail = (status, message) => { throw new HttpError(status, message); };
export const GEEN_LOCATIE_MSG = 'We weten nog niet goed waar je bent. Zet je locatie aan en probeer het zo nog eens.';
export const WACHT_MSG = 'Even wachten: deze power-up kun je pas na 2 minuten opnieuw kopen.';

export function powerupsRouter(deps) {
  deps.timingService ??= createTimingService(deps);
  const { repo } = deps;
  const r = Router();
  r.post('/:soort', requireRole('team'), requireActiveTeam, handle((req) => {
    const { team, hike } = req;
    const soort = req.params.soort;
    if (!SOORTEN.includes(soort)) fail(404, 'Onbekende power-up');
    const key = String(req.get('Idempotency-Key') ?? '').trim();
    if (!key) fail(400, 'Idempotency-Key ontbreekt');
    if (key.length > 200) fail(400, 'Idempotency-Key is te lang (max. 200 tekens)');
    const eerder = repo.getPowerupPurchase(team.id, key);
    if (eerder && eerder.soort !== soort) fail(409, 'Deze Idempotency-Key is al gebruikt voor een andere power-up');
    // Taak 10 (G12): herhaling → opgeslagen antwoord met het oorspronkelijke tijdstip; geen nieuwe correctie.
    if (eerder) return { antwoord: eerder.antwoord, strafMin: eerder.strafMin, herhaald: true, at: eerder.at };

    const instelling = powerupSettings(hike.settings)[soort];
    if (!instelling.aan) fail(409, 'Deze power-up staat uit');
    const t = deps.now();
    if (clockState(repo.listClockEvents(team.id), t).status !== 'running') fail(409, 'Power-ups kun je alleen kopen als je klok loopt');
    const last = repo.lastPowerupAt(team.id, soort);
    if (last != null && t - last < COOLDOWN_MS) fail(409, WACHT_MSG);
    // Alleen een nauwkeurige fix (zoals tracking) die volgens telefoon-ts én servertijd (receivedAt) vers is.
    const maxAcc = hike.settings?.maxAccuracyM ?? DEFAULT_SETTINGS.maxAccuracyM;
    const fix = repo.lastGoodFix(team.id, maxAcc, t - FIX_MAX_AGE_MS);
    if (!fix || t - fix.receivedAt > FIX_MAX_AGE_MS) fail(409, GEEN_LOCATIE_MSG);

    // Antwoord berekenen (alleen eigen team); mislukt dit, dan wordt er niets gerekend.
    const pos = { lat: fix.lat, lon: fix.lon };
    const cps = repo.listCheckpoints(hike.id);
    let antwoord;
    if (soort === 'opRoute') {
      if (!hike.route?.length) fail(409, 'Er is nog geen route');
      antwoord = opRoute({ routeIndex: routeIndex(hike.route), pos, offRouteM: hike.settings?.offRouteM ?? 50 });
    } else if (soort === 'welkKruispunt') {
      antwoord = welkKruispunt({ checkpoints: cps, pos });
      if (antwoord.nummer == null) fail(409, 'Er zijn nog geen kruispunten');
    } else {
      const graph = deps.walkGraph?.get(hike.id) ?? null;
      if (!graph) deps.walkGraph?.ensure(hike.id).catch(() => {});
      antwoord = terugNaarLaatste({ checkpoints: cps, statuses: deps.tracking.progressOf(team, cps).statuses,
        route: hike.route, graph, pos });
      if (!antwoord) fail(409, 'Er is nog geen route');
    }

    // Opslaan: aankoop (uniek op team + sleutel) en correctie samen. Synchroon → geen andere request ertussen,
    // maar de controles staan voor de zekerheid ook binnen de transactie.
    const { at } = deps.timingService.addPowerupPenalty(team, { strafMin: instelling.strafMin, naam: POWERUP_NAMEN[soort], by: team.name },
      (correctionId, tx) => {
        if (repo.getPowerupPurchase(team.id, key)) fail(409, WACHT_MSG); // rolt de correctie terug
        const l = repo.lastPowerupAt(team.id, soort);
        if (l != null && tx - l < COOLDOWN_MS) fail(409, WACHT_MSG);
        repo.insertPowerupPurchase({ teamId: team.id, soort, key, strafMin: instelling.strafMin, antwoord, correctionId, at: tx });
      });
    deps.realtime?.emitPowerup?.(hike.id, { teamId: team.id, soort, strafMin: instelling.strafMin, at });
    return { antwoord, strafMin: instelling.strafMin, herhaald: false, at };
  }));
  return r;
}
