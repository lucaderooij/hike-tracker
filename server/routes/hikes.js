import express, { Router } from 'express';
import { POWERUP_NAMEN } from '../logic/powerups.js';
import { requireRole } from '../auth.js';
import { createHikeService, HttpError } from '../services/hikeService.js';
import { createCheckpointService } from '../services/checkpointService.js';
import { clockState, totalWithCorrections } from '../logic/clock.js';
import { createTimingService } from '../services/timingService.js';
import { BANDEN as ACC_BANDEN } from '../logic/nauwkeurigheidKaart.js';
import { createScanService } from '../services/scanService.js';
import { qrSvg } from '../services/qrSvg.js';
import { publicOrigin } from './origin.js';
import { pauzeBijPostenMs } from '../services/export.js';
import { verrijkAlerts } from '../services/postVerplicht.js';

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

const r0 = (x) => (x == null ? null : Math.round(x));
/** Nearest-rank-percentiel van een gesorteerde lijst. */
const pct = (v, p) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
// Bovengrens (incl.) per band; null = meer dan 50 m. Eén bron: de nauwkeurigheidskaart (ronde 4 taak 4).
export { BANDEN as ACC_BANDEN } from '../logic/nauwkeurigheidKaart.js';

/** Samengevoegde nauwkeurigheid (meters, afgerond) van accuracy-waarden: geen team-informatie (na ronde 3). */
export function accuracyStats(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  const n = v.length;
  if (!n) return { n: 0, medianM: null, p75M: null, p90M: null, p95M: null };
  const median = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  return { n, medianM: r0(median), p75M: r0(pct(v, 0.75)), p90M: r0(pct(v, 0.9)), p95M: r0(pct(v, 0.95)) };
}

/** Verdeling in banden (≤ 5, 5–10, 10–20, 20–50, > 50 m), percentages afgerond. */
export function accuracyBanden(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return [];
  return ACC_BANDEN.map((tot, i) => {
    const van = i ? ACC_BANDEN[i - 1] : -Infinity;
    const c = v.filter((x) => x > van && (tot == null || x <= tot)).length;
    return { tot, pct: Math.round((100 * c) / v.length) };
  });
}

/** Drempels voor de cumulatieve verdeling (percentage metingen ≤ drempel), o.a. voor het advies "Negeer locaties". */
export const ACC_CUMUL = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];
/** Per-hike-cijfers alleen bij minstens zoveel patrouilles met metingen (anders zijn het de cijfers van één patrouille). */
export const MIN_PATROUILLES_PER_HIKE = 3;

export function accuracyCumul(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return [];
  return ACC_CUMUL.map((tot) => ({ tot, pct: Math.round((100 * v.filter((x) => x <= tot).length) / v.length) }));
}

/**
 * Algemeen beeld over de laatste `limit` afgeronde hikes met patrouillemetingen. `cache` ({}) houdt de laatste
 * uitkomst vast met als sleutel de ids + finished_at van de gebruikte hikes: fixes van een afgeronde hike veranderen
 * niet meer, en afronden/verwijderen verandert de sleutel vanzelf.
 */
export function accuracyOverzicht(repo, cache = {}, limit = 3) {
  const hikes = repo.recentFinishedWithAccuracy(limit);
  const key = hikes.map((h) => `${h.id}:${h.finishedAt}`).join(',');
  if (cache.key === key && cache.value) return cache.value;
  const alle = [];
  let patrouilles = 0;
  const perHike = hikes.map((h) => {
    const { values, teams } = repo.patrolAccuracies(h.id);
    patrouilles += teams;
    for (const x of values) alle.push(x);
    const s = accuracyStats(values);
    const genoeg = teams >= MIN_PATROUILLES_PER_HIKE;
    return { name: h.name, date: h.date, n: s.n, medianM: genoeg ? s.medianM : null, p90M: genoeg ? s.p90M : null };
  });
  // Ook het totaal pas vanaf 3 patrouilles: anders zijn het de cijfers van één of twee patrouilles.
  const teWeinig = alle.length > 0 && patrouilles < MIN_PATROUILLES_PER_HIKE;
  const value = teWeinig
    ? { leeg: false, teWeinig, ...accuracyStats([]), n: alle.length, banden: [], cumul: [], hikes: perHike }
    : { leeg: alle.length === 0, teWeinig, ...accuracyStats(alle), banden: accuracyBanden(alle), cumul: accuracyCumul(alle), hikes: perHike };
  cache.key = key; cache.value = value;
  return value;
}

export function hikesRouter(deps) {
  const svc = createHikeService(deps);
  deps.checkpointService ??= createCheckpointService(deps);
  const cps = deps.checkpointService;
  const r = Router();
  const accCache = {};
  r.use(requireRole('leiding'));
  const who = (req) => req.user.name;

  r.get('/', handle(() => svc.list()));
  r.get('/accuracy-overzicht', handle(() => accuracyOverzicht(deps.repo, accCache)));
  r.post('/', handle((req) => ({ id: svc.create(req.body ?? {}, who(req)) })));
  r.get('/:id/live', handle((req) => {
    const { repo, now, tracking } = deps;
    const hike = repo.getHike(Number(req.params.id));
    if (!hike) throw new HttpError(404, 'Niet gevonden');
    const t = now();
    const checkpoints = repo.listCheckpoints(hike.id);
    const hier = deps.postPauze?.hierPerTeam(hike, who(req), t) ?? new Map(); // Fixronde 1 (Q4): "Pauze aan" op de teamkaart
    const teams = repo.actieveTeams(hike.id).map((team) => {
      const events = repo.listClockEvents(team.id);
      const clock = clockState(events, t);
      const corrections = repo.listCorrections(team.id);
      return { id: team.id, name: team.name, color: team.color, lastFix: repo.lastFix(team.id),
        ...tracking.progressOf(team, checkpoints), clock, ...tracking.distanceInfo(team, hike, t, { maxAgeMs: 25_000 }),
        totalMs: totalWithCorrections(clock.elapsedMs, corrections), corrections,
        powerups: repo.listPowerupPurchases(team.id).map((p) => ({ ...p, naam: POWERUP_NAMEN[p.soort] ?? p.soort })),
        contacts: repo.contactsForTeam(team.id).map(({ name, phone }) => ({ name, phone })),
        telefoon: tracking.telefoonVan('team', team.id, t),
        postPauze: deps.postPauze?.status(team.id, t) ?? null, postHier: hier.get(team.id) ?? null,
        postPauzeMs: pauzeBijPostenMs(events, t) }; // Ronde 6 Taak 7: "Pauze bij post …" op de teamkaart
    });
    const leiding = repo.lastFixesByLeiding(hike.id).map((f) => ({ name: f.leidingName, lastFix: f,
      phone: repo.contactForLeiding(f.leidingName)?.phone ?? null, telefoon: tracking.telefoonVan('leiding', f.leidingName, t) }));
    return { hike, checkpoints, teams, leiding, openAlerts: verrijkAlerts(repo, hike, repo.listAlerts(hike.id, { open: true }), t), // Ronde 6 Taak 8
      canUndoStop: deps.timingService.canUndoStop(hike.id) };
  }));
  // Ronde 6 Taak 7 (J12, J16): postscherm — stand per patrouille en postlogboek. Kijken mag altijd (geen locatiecheck).
  r.get('/:id/posten/:checkpointId', handle((req) => {
    const o = deps.postPauze?.overzicht(req.params.id, req.params.checkpointId, deps.now(), who(req));
    if (!o) throw new HttpError(404, 'Niet gevonden');
    return o;
  }));
  r.get('/:id', handle((req) => svc.detail(req.params.id)));
  r.patch('/:id', handle((req) => { svc.update(req.params.id, req.body ?? {}, who(req)); }));
  r.post('/:id/activate', handle((req) => { svc.activate(req.params.id, who(req)); }));
  r.post('/:id/finish', handle((req) => { svc.finish(req.params.id, who(req)); }));
  r.delete('/:id', handle((req) => { svc.remove(req.params.id, who(req)); cps.forget(req.params.id); }));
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
  // Ronde 5 Taak 2 (I2, P3, P4): QR-codes bij start en finish, wisselende finish-code en scans.
  deps.scanService ??= createScanService(deps);
  const scans = deps.scanService;
  const host = publicOrigin;
  r.get('/:id/qr/wissel', handleAsync(async (req) => {
    const { url, geldigTot } = scans.wisselUrl(host(req), req.params.id);
    return { svg: await qrSvg(url), geldigTot };
  }));
  r.get('/:id/qr/post/:cp.svg', handleAsync(async (req, res) => {
    res.type('image/svg+xml').send(await qrSvg(scans.postCodeUrl(host(req), req.params.id, req.params.cp)));
  }));
  r.get('/:id/qr/:soort.svg', handleAsync(async (req, res) => {
    res.type('image/svg+xml').send(await qrSvg(scans.codeUrl(host(req), req.params.id, req.params.soort)));
  }));
  r.post('/:id/qr/nieuw', handle((req) => { scans.nieuweSleutel(req.params.id, who(req)); }));
  r.get('/:id/scans', handle((req) => scans.list(req.params.id)));
  r.post('/:id/checkpoints', handle((req) => cps.add(req.params.id, req.body ?? {}, who(req))));
  return r;
}
