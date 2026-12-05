import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { clockState } from '../logic/clock.js';
import { SOORTEN, POWERUP_NAMEN, powerupSettings } from '../logic/powerups.js';
import { MAX_FIXES } from '../services/tracking.js';

export const TRACK_MAX_POINTS = 5000;
// Ronde 2 Taak 10: alleen expliciet false zet de kaart uit (oude hikes hebben de sleutel niet).
const patrolMapOn = (hike) => hike.settings?.patrolMap !== false;

// Ronde 2 Taak 12: alleen de aangezette power-ups met naam en straftijd voor het patrouillescherm.
const aangezettePowerups = (hike) => {
  const ps = powerupSettings(hike.settings);
  return SOORTEN.filter((k) => ps[k].aan).map((soort) => ({ soort, naam: POWERUP_NAMEN[soort], strafMin: ps[soort].strafMin }));
};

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
      clock: clockState(deps.repo.listClockEvents(team.id), t), serverNow: t,
      techniques: deps.tracking.techniquesOf(team, hike, deps.repo.listCheckpoints(hike.id)),
      patrolMap: patrolMapOn(hike), powerups: aangezettePowerups(hike) });
  });
  // Uitbreiding Taak 11: eigen gelopen spoor voor de patrouillekaart (uitsluitend fixes van het eigen team).
  r.get('/patrol/track', requireRole('team'), requireActiveTeam, (req, res) => {
    if (!patrolMapOn(req.hike)) return res.status(403).json({ error: 'De live kaart staat uit' });
    const maxAcc = req.hike.settings?.maxAccuracyM ?? 50;
    const fixes = deps.repo.listFixes({ hikeId: req.hike.id, teamId: req.team.id })
      .filter((f) => f.accuracy == null || f.accuracy <= maxAcc)
      .slice(-TRACK_MAX_POINTS)
      .map((f) => [f.lat, f.lon, f.ts]);
    res.json({ fixes, maxAccuracyM: maxAcc });
  });
  return r;
}
