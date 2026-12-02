// Map-matching op de route (R17): projecties van een punt per passage en voortgang langs de route.
import { distPointSegmentM, polylineLengths } from './geo.js';

const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);

/** Voorbereide route: punten als {lat,lon} plus cumulatieve afstand. */
export function routeIndex(route) {
  const pts = (route ?? []).map(pt);
  return { pts, cum: polylineLengths(pts) };
}

/** Kortste afstand van p tot de routelijn (m). */
export function distToRouteM(index, p) {
  const { pts } = index;
  if (pts.length < 2) return pts.length ? distPointSegmentM(p, pts[0], pts[0]).dist : Infinity;
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distPointSegmentM(p, pts[i - 1], pts[i]).dist);
  return best;
}

/**
 * Projecties van p op de route binnen maxDistM, één per passage (opeenvolgende segmenten binnen
 * maxDistM vormen één passage; per passage de dichtstbijzijnde projectie). Gesorteerd op d.
 */
export function passageCandidates(index, p, maxDistM) {
  const { pts, cum } = index;
  const out = [];
  let group = null;
  for (let i = 1; i < pts.length; i++) {
    const { dist, t } = distPointSegmentM(p, pts[i - 1], pts[i]);
    if (dist <= maxDistM) {
      const c = { d: cum[i - 1] + t * (cum[i] - cum[i - 1]), dist };
      if (!group) { group = c; out.push(c); } else if (dist < group.dist) { out[out.length - 1] = c; group = c; }
    } else group = null;
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * Gematchte voortgang van p gegeven huidige voortgang P: kleinste kandidaat ≥ P − backM.
 * null = geen match (buiten de route of alleen passages achter P).
 */
export function matchProgress(index, p, P, { maxDistM = 25, backM = 20 } = {}) {
  const c = passageCandidates(index, p, maxDistM).find((k) => k.d >= P - backM);
  return c ? c.d : null;
}
