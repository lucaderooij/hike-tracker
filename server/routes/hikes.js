import express, { Router } from 'express';
import { POWERUP_NAMEN } from '../logic/powerups.js';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';
import { createCheckpointService } from '../services/checkpointService.js';
import { clockState, totalWithCorrections } from '../logic/clock.js';
import { createTimingService } from '../services/timingService.js';

/** Wraps a sync handler: HttpError -> {error} with its status. */
export const handle = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

/** Async variant van handle. */
export const handleAsync = (fn) => async (req, res, next) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

const gpxBody = express.text({
  type: ['application/gpx+xml', 'text/xml', 'application/xml', 'application/octet-stream'], limit: '5mb' });
const gpxBodyErrors = (err, req, res, next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Bestand is te groot (max. 5 MB)' });
  if (err?.status === 400 || err?.status === 415) return res.status(400).json({ error: 'Ongeldig GPX-bestand' });
  next(err);
};

/** Mediaan (gemiddelde van middelste twee) en p90 (nearest-rank) van accuracy-waarden. */
export function accuracyStats(teamId, values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  const n = v.length;
  if (!n) return { teamId, medianM: null, p90M: null, n: 0 };
  const medianM = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  const p90M = v[Math.min(n - 1, Math.ceil(0.9 * n) - 1)];
  return { teamId, medianM, p90M, n };
}

export function hikesRouter(deps) {
  const svc = createHikeService(deps);
  deps.checkpointService ??= createCheckpointService(deps);
  const cps = deps.checkpointService;
  const r = Router();
  r.use(requireRole('leiding'));
  const who = (req) => req.user.name;

  r.get('/', handle(() => svc.list()));
  r.post('/', handle((req) => ({ id: svc.create(req.body ?? {}, who(req)) })));
  r.get('/:id/live', handle((req) => {
    const { repo, now, tracking } = deps;
    const hike = repo.getHike(Number(req.params.id));
    if (!hike) throw new HttpError(404, 'Niet gevonden');
    const t = now();
    const checkpoints = repo.listCheckpoints(hike.id);
    const teams = repo.actieveTeams(hike.id).map((team) => {
      const clock = clockState(repo.listClockEvents(team.id), t);
      const corrections = repo.listCorrections(team.id);
      return { id: team.id, name: team.name, color: team.color, lastFix: repo.lastFix(team.id),
        ...tracking.progressOf(team, checkpoints), clock, ...tracking.distanceInfo(team, hike, t, { maxAgeMs: 25_000 }),
        totalMs: totalWithCorrections(clock.elapsedMs, corrections), corrections,
        powerups: repo.listPowerupPurchases(team.id).map((p) => ({ ...p, naam: POWERUP_NAMEN[p.soort] ?? p.soort })),
        contacts: repo.contactsForTeam(team.id).map(({ name, phone }) => ({ name, phone })) };
    });
    const leiding = repo.lastFixesByLeiding(hike.id).map((f) => ({ name: f.leidingName, lastFix: f,
      phone: repo.contactForLeiding(f.leidingName)?.phone ?? null }));
    return { hike, checkpoints, teams, leiding, openAlerts: repo.listAlerts(hike.id, { open: true }),
      canUndoStop: deps.timingService.canUndoStop(hike.id) };
  }));
  r.get('/:id', handle((req) => svc.detail(req.params.id)));
  r.patch('/:id', handle((req) => { svc.update(req.params.id, req.body ?? {}, who(req)); }));
  r.post('/:id/activate', handle((req) => { svc.activate(req.params.id, who(req)); }));
  r.post('/:id/finish', handle((req) => { svc.finish(req.params.id, who(req)); }));
  r.delete('/:id', handle((req) => { svc.remove(req.params.id, who(req)); cps.forget(req.params.id); }));
  r.get('/:id/accuracy', handle((req) => {
    const hike = deps.repo.getHike(Number(req.params.id));
    if (!hike) throw new HttpError(404, 'Niet gevonden');
    return { teams: deps.repo.actieveTeams(hike.id).map((t) => accuracyStats(t.id,
      deps.repo.listFixes({ hikeId: hike.id, teamId: t.id }).map((f) => f.accuracy))) };
  }));
  r.post('/:id/teams/enable-all', handle((req) => svc.enableAllTeams(req.params.id, who(req))));
  r.post('/:id/teams/bulk', handle((req) => svc.createTeamsBulk(req.params.id, req.body ?? {}, who(req))));
  r.post('/:id/teams', handle((req) => svc.createTeam(req.params.id, req.body ?? {}, who(req))));
  r.post('/:id/gpx', gpxBody, gpxBodyErrors,
    handle((req) => cps.uploadGpx(req.params.id, typeof req.body === 'string' ? req.body : '', who(req))));
  // Ronde 2 Taak 1: achtergrondtaak met voortgang.
  r.post('/:id/checkpoints/compute', handle((req, res) => { res.status(202); return cps.startCompute(req.params.id, who(req)); }));
  r.get('/:id/checkpoints/compute', handle((req) => cps.status(req.params.id)));
  deps.timingService ??= createTimingService(deps);
  r.post('/:id/clock', handle((req) => deps.timingService.hikeClock(req.params.id, req.body?.action, who(req))));
  r.post('/:id/checkpoints', handle((req) => cps.add(req.params.id, req.body ?? {}, who(req))));
  return r;
}
