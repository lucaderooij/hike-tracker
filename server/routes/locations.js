import { Router } from 'express';
import { requireRole, requireActiveTeam } from '../auth.js';
import { clockState, stoppedByLeiding } from '../logic/clock.js';
import { qrInstellingen } from '../logic/qr.js';
import { naarFinish } from '../logic/naarFinish.js';
import { SOORTEN, POWERUP_NAMEN, powerupSettings } from '../logic/powerups.js';
import { MAX_FIXES } from '../services/tracking.js';
import { patrouilleWacht } from '../services/postVerplicht.js';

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
    const out = deps.tracking.ingest(req.user, fixes, req.body?.telefoon); // telefoon: Ronde 4 Taak 2, alleen geheugen
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.json(out);
  });
  r.get('/patrol/status', requireRole('team'), requireActiveTeam, (req, res) => {
    const t = deps.now();
    const { team, hike } = req;
    const events = deps.repo.listClockEvents(team.id);
    res.json({ team: { id: team.id, name: team.name, color: team.color }, hike: { name: hike.name },
      clock: clockState(events, t), serverNow: t,
      // Ronde 6 Taak 5: lopende postpauze { postNaam, sinds, eindigtOm } of null.
      postPauze: (() => { const p = deps.postPauze?.status(team.id, t); return p ? { postNaam: p.postNaam, postLabel: p.postLabel, sinds: p.sinds, eindigtOm: p.eindigtOm } : null; })(),
      // Ronde 6 Taak 8: melding "nog niet bij post … gezien" zolang die geldt, of null.
      wachtOpPost: patrouilleWacht(deps.repo, team),
      techniques: deps.tracking.techniquesOf(team, hike, deps.repo.listCheckpoints(hike.id)),
      patrolMap: patrolMapOn(hike), powerups: aangezettePowerups(hike),
      // Ronde 3 Taak 9 (L9): gestopt door leiding → patrouillescherm toont de kaart met een route naar de finish.
      naarFinish: stoppedByLeiding(events, t),
      // Ronde 5 Taak 3 (P4): knop "Mijn finish-code" als leiding de patrouille scant.
      mijnFinishCode: (() => { const q = qrInstellingen(hike.settings); return q.aan && q.leidingScant.aan; })() });
  });
  // Ronde 3 Taak 9 (G11, L9): route van de opgegeven eigen positie naar de finish; alleen het eigen team (token), alleen
  // na een stop door leiding. Het antwoord bevat geen gegevens van andere teams. Na "Hike afronden" 403 (requireActiveTeam).
  r.get('/patrol/naar-finish', requireRole('team'), requireActiveTeam, (req, res) => {
    const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(req.query.from ?? ''));
    const pos = m && { lat: Number(m[1]), lon: Number(m[2]) };
    if (!pos || Math.abs(pos.lat) > 90 || Math.abs(pos.lon) > 180) return res.status(400).json({ error: 'Ongeldige positie' });
    if (!stoppedByLeiding(deps.repo.listClockEvents(req.team.id), deps.now())) return res.status(409).json({ error: 'Jullie tijd loopt nog' });
    const graph = deps.walkGraph?.get(req.hike.id) ?? null;
    if (!graph) deps.walkGraph?.ensure(req.hike.id)?.catch?.(() => {}); // op de achtergrond ophalen; nu een rechte lijn
    const out = naarFinish({ route: req.hike.route, graph, pos });
    if (!out) return res.status(404).json({ error: 'Deze hike heeft geen route' });
    res.json(out);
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
