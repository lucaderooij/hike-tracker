import { Router } from 'express';
import { requireRole } from '../auth.js';
import { HttpError } from '../services/hikeService.js';
import { handle } from './hikes.js';
import { verplichtePosten } from '../services/postVerplicht.js';
import { buildResults, statusTimeline, buildCsv, buildTeamGpx, decimateFixes, slug } from '../services/export.js';

const round6 = (x) => Math.round(x * 1e6) / 1e6;

/** Leiding-only: resultaten, tracks, CSV- en GPX-export (spec §4b). */
export function exportRouter({ repo, tracking, now = Date.now }) {
  const r = Router();
  const leiding = requireRole('leiding');
  const hikeOf = (id) => { const h = repo.getHike(Number(id)); if (!h) throw new HttpError(404, 'Niet gevonden'); return h; };

  function results(hikeId) {
    const hike = hikeOf(hikeId);
    const checkpoints = repo.listCheckpoints(hike.id);
    const t = now();
    // Ronde 5 Taak 8: open voorstellen per patrouille (klassement "wacht op controle", CSV-kolom "Controle").
    const open = new Map();
    for (const v of repo.listVoorstellen(hike.id)) if (v.status === 'open') open.set(v.teamId, (open.get(v.teamId) ?? 0) + 1);
    const teams = repo.actieveTeams(hike.id).map((team) => ({
      team, ...(({ statuses, bronnen, wachtOpPost }) => ({ statuses, bronnen, wachtOpPost }))(tracking.progressOf(team, checkpoints)), openVoorstellen: open.get(team.id) ?? 0,
      statusTimeline: statusTimeline({ checkpointCount: checkpoints.length,
        hits: repo.listHits(team.id), overrides: repo.listOverrides(team.id), posten: verplichtePosten(checkpoints),
        bezoeken: repo.listPostBezoeken(hike.id).filter((b) => b.teamId === team.id) }),
      events: repo.listClockEvents(team.id), corrections: repo.listCorrections(team.id),
      ...tracking.distanceInfo(team, hike, t),
    }));
    return { ...buildResults({ hike, checkpoints, teams, alerts: repo.listAlerts(hike.id), log: repo.listLog(hike.id), now: t }),
      voorstelRun: repo.voorstelRun(hike.id)?.status ?? null };
  }

  r.get('/hikes/:id/results', leiding, handle((req) => results(req.params.id)));

  r.get('/hikes/:id/tracks', leiding, handle((req) => {
    const hike = hikeOf(req.params.id);
    const maxAcc = hike.settings?.maxAccuracyM ?? 50;
    const usable = (f) => f.accuracy == null || f.accuracy <= maxAcc;
    // Uitbreiding Taak 16: ?matched=1 → ook het spoor over de weg (zelfde, gecachete matching als de afstand);
    // null zonder wegennet of zonder bruikbare punten.
    const withMatched = req.query.matched === '1', t = now();
    return { teams: repo.actieveTeams(hike.id).map((team) => {
      const out = { id: team.id, name: team.name, color: team.color,
        fixes: decimateFixes(repo.listFixes({ hikeId: hike.id, teamId: team.id }).filter(usable), 5000).map((f) => [f.lat, f.lon, f.ts]) };
      if (withMatched) {
        const m = tracking.matchedOf(team, hike, t).match;
        const r = (line) => line.map(([la, lo]) => [round6(la), round6(lo)]);
        out.matched = m ? { path: r(m.path), bridges: m.bridges.map(r), distanceM: m.distanceM } : null;
      }
      return out;
    }) };
  }));

  r.get('/hikes/:id/export.csv', leiding, handle((req, res) => {
    const data = results(req.params.id);
    res.set('Content-Type', 'text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="${slug(data.hike.name, 'hike')}.csv"`)
      .send(buildCsv(data.teams, { bezig: data.voorstelRun === 'bezig' }));
  }));

  r.get('/teams/:id/track.gpx', leiding, handle((req, res) => {
    const team = repo.getTeam(Number(req.params.id));
    if (!team || team.disabledAt != null) throw new HttpError(404, 'Niet gevonden'); // uitgezet: niet in export (Taak 9)
    // Zelfde filter als /tracks: onnauwkeurige fixes weg, fixes zonder accuracy houden.
    const maxAcc = repo.getHike(team.hikeId)?.settings?.maxAccuracyM ?? 50;
    const fixes = repo.listFixes({ hikeId: team.hikeId, teamId: team.id })
      .filter((f) => f.accuracy == null || f.accuracy <= maxAcc);
    res.set('Content-Type', 'application/gpx+xml; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="${slug(team.name, 'team')}.gpx"`)
      .send(buildTeamGpx(team, fixes));
  }));
  return r;
}
