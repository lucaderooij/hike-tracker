// Melding "buiten de route" (pure logica, Uitbreiding Taak 2).
// Alleen nauwkeurige fixes (accuracy <= maxAccuracyM) tellen. sinceAt = eerste fix van de huidige reeks fixes die
// allemaal verder dan offRouteM van de route liggen (na de laatste fix binnen offRouteM). n = aantal verstreken
// intervallen van offRouteMinutes sinds sinceAt; due zodra n groter is dan het al verstuurde aantal voor die sinceAt.
import { distToRouteM } from '../geo/route.js';

export function offRouteDue({ fixes, routeIndex, now, offRouteM, offRouteMinutes, maxAccuracyM, alreadySent = 0 }) {
  const none = { due: false, sinceAt: null, n: 0 };
  if (!routeIndex || routeIndex.pts.length < 2) return none;
  let sinceAt = null;
  for (let i = fixes.length - 1; i >= 0; i--) {
    const f = fixes[i];
    if (f.accuracy != null && f.accuracy > maxAccuracyM) continue;
    if (distToRouteM(routeIndex, f) <= offRouteM) break;
    sinceAt = f.ts;
  }
  if (sinceAt == null) return none;
  const n = Math.max(0, Math.floor((now - sinceAt) / (offRouteMinutes * 60000)));
  return { due: n > alreadySent, sinceAt, n };
}
