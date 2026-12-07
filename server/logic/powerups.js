// Ronde 2 Taak 11 (F13, K7): antwoorden van de power-ups (pure logica). Alleen gegevens van het eigen team.
import { haversineM } from '../geo/geo.js';
import { distToRouteM } from '../geo/route.js';
import { shortestPath } from '../geo/shortestPath.js';

export const SOORTEN = ['opRoute', 'welkKruispunt', 'terugNaarLaatste'];
export const POWERUP_NAMEN = Object.freeze({
  opRoute: 'Zit ik goed?', welkKruispunt: 'Bij welk kruispunt ben ik?', terugNaarLaatste: 'Breng mij terug',
});
export const POWERUP_DEFAULTS = Object.freeze({
  opRoute: Object.freeze({ aan: false, strafMin: 5 }),
  welkKruispunt: Object.freeze({ aan: false, strafMin: 5 }),
  terugNaarLaatste: Object.freeze({ aan: false, strafMin: 10 }),
});
export const COOLDOWN_MS = 2 * 60_000;
export const FIX_MAX_AGE_MS = 2 * 60_000;

/** Instellingen van een hike aangevuld met de standaard (oude hikes zonder sleutel: alles uit). */
export function powerupSettings(settings) {
  const cur = settings?.powerups ?? {};
  return Object.fromEntries(SOORTEN.map((k) => [k, { ...POWERUP_DEFAULTS[k], ...(cur[k] ?? {}) }]));
}

const ll = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);

export function opRoute({ routeIndex, pos, offRouteM = 50 }) {
  const d = distToRouteM(routeIndex, pos);
  return { opRoute: d <= offRouteM, afstandM: Math.round(d) };
}

export function welkKruispunt({ checkpoints, pos }) {
  let best = null, bestD = Infinity;
  for (const c of checkpoints) { const d = haversineM(pos, c); if (d < bestD) { bestD = d; best = c; } }
  return best ? { nummer: best.seq + 1, afstandM: Math.round(bestD) } : { nummer: null, afstandM: null };
}

/** Laatst afgestreepte kruispunt (hoogste seq met status hit); geen → begin van de route (nummer null). */
export function terugNaarLaatste({ checkpoints, statuses, route, graph, pos }) {
  let doel = null, nummer = null;
  for (let i = statuses.length - 1; i >= 0; i--) {
    if (statuses[i] !== 'hit' && statuses[i] !== 'wacht_op_post') continue; // Ronde 6 Taak 8: wachten = wel bereikt
    const c = checkpoints.find((x) => x.seq === i);
    if (c) { doel = c; nummer = c.seq + 1; break; }
  }
  if (!doel) doel = route?.length ? ll(route[0]) : null;
  if (!doel) return null;
  const r = graph ? shortestPath(graph, pos, doel) : null;
  if (r) {
    const pad = r.path.map((p) => (Array.isArray(p) ? p : [p.lat, p.lon]));
    return { nummer, pad, afstandM: Math.round(r.distanceM) };
  }
  return { nummer, pad: [[pos.lat, pos.lon], [doel.lat, doel.lon]], afstandM: Math.round(haversineM(pos, doel)), bijbenadering: true };
}
