// Navigatie op de live kaart (Uitbreiding Taak 10b): kortste loop-/fietspad van leiding naar een team.
import { Router } from 'express';
import { requireRole } from '../auth.js';
import { shortestPath } from '../geo/shortestPath.js';

const WALK_KMH = 5, BIKE_KMH = 15;
const minutes = (m, kmh) => Math.max(1, Math.round((m / 1000 / kmh) * 60));

export function navigateRouter({ repo, walkGraph }) {
  const r = Router();
  r.get('/:id/navigate', requireRole('leiding'), async (req, res, next) => {
    try {
      const hike = repo.getHike(Number(req.params.id));
      const team = repo.getTeam(Number(req.query.teamId));
      if (!hike || !team || team.hikeId !== hike.id) return res.status(404).json({ error: 'Niet gevonden' });
      const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(req.query.from ?? ''));
      const from = m && { lat: Number(m[1]), lon: Number(m[2]) };
      if (!from || Math.abs(from.lat) > 90 || Math.abs(from.lon) > 180) return res.status(400).json({ error: 'Ongeldige startpositie' });
      const fix = repo.lastFix(team.id);
      if (!fix) return res.status(404).json({ error: `Nog geen locatie van ${team.name}` });
      const graph = walkGraph.get(hike.id);
      if (!graph) {
        walkGraph.ensure(hike.id).catch(() => {});
        return res.status(503).json({ error: 'Kaartgegevens nog niet beschikbaar' });
      }
      const route = shortestPath(graph, from, { lat: fix.lat, lon: fix.lon });
      if (!route) return res.status(422).json({ error: 'Buiten het kaartgebied — gebruik Google Maps' });
      res.json({ path: route.path, distanceM: Math.round(route.distanceM), walkMin: minutes(route.distanceM, WALK_KMH),
        bikeMin: minutes(route.distanceM, BIKE_KMH), teamFixTs: fix.ts });
    } catch (e) { next(e); }
  });
  return r;
}
