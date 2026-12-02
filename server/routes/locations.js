import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { clockState } from '../logic/clock.js';
import { MAX_FIXES } from '../services/tracking.js';

export function locationsRouter(deps) {
  const r = Router();
  r.post('/locations', requireRole('team', 'leiding'), requireActiveTeam, (req, res) => {
    const fixes = req.body?.fixes;
    if (!Array.isArray(fixes) || fixes.length > MAX_FIXES) return res.status(400).json({ error: 'Ongeldige invoer' });
    const out = deps.tracking.ingest(req.user, fixes);
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.json(out);
  });
  r.get('/patrol/status', requireRole('team'), requireActiveTeam, (req, res) => {
    const t = deps.now();
    const { team, hike } = req;
    res.json({ team: { id: team.id, name: team.name, color: team.color }, hike: { name: hike.name },
      clock: clockState(deps.repo.listClockEvents(team.id), t), serverNow: t });
  });
  return r;
}
