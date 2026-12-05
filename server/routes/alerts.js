import { Router } from 'express';
import { requireRole } from '../auth.js';
import { handle } from './hikes.js';
import { HttpError, ARCHIVED_MSG } from '../services/hikeService.js';

export function alertsRouter({ repo, realtime, now = Date.now }) {
  const r = Router();
  r.use(requireRole('leiding'));
  r.post('/:id/dismiss', handle((req) => {
    const alert = repo.getAlert(Number(req.params.id));
    if (!alert) throw new HttpError(404, 'Melding niet gevonden');
    const team = repo.getTeam(alert.teamId);
    if (repo.getHike(team.hikeId)?.status === 'finished') throw new HttpError(409, ARCHIVED_MSG);
    if (alert.dismissedAt != null) return { ok: true };
    const t = now();
    repo.dismissAlert(alert.id, req.user.name, t);
    repo.log(team.hikeId, req.user.name, 'alert.dismiss', { alertId: alert.id, teamId: alert.teamId }, t);
    realtime?.emitAlertDismissed(team.hikeId, { id: alert.id });
  }));
  return r;
}
