// Melding "buiten de route" (pure logica, Uitbreiding Taak 2).
// Alleen nauwkeurige fixes (accuracy <= maxAccuracyM) tellen. sinceAt = eerste fix van de huidige reeks fixes die
// allemaal verder dan offRouteM van de route liggen (na de laatste fix binnen offRouteM). n = aantal verstreken
// intervallen van offRouteMinutes sinds sinceAt; due zodra n groter is dan het al verstuurde aantal voor die sinceAt.
import { distToRouteM } from '../geo/route.js';
import { routeStatus } from './adaptief.js';
// Na ronde 3 (gpsAdaptief): een fix telt pas als van de route als afstand − accuracy > offRouteM; een onzekere fix
// (afstand > offRouteM, afstand − accuracy ≤ offRouteM) wordt overgeslagen (zie adaptief.js routeStatus). Komen er na de laatste
// zekere "van"-fix langer dan 2 × offRouteMinutes alleen onzekere fixes binnen, dan is de reeks voorbij (geen oude melding die blijft).

export function offRouteDue({ fixes, routeIndex, now, offRouteM, offRouteMinutes, maxAccuracyM, alreadySent = 0, gpsAdaptief = false }) {
  const none = { due: false, sinceAt: null, n: 0 };
  if (!routeIndex || routeIndex.pts.length < 2) return none;
  const s = { offRouteM, gpsAdaptief };
  let sinceAt = null, nieuwsteOnzeker = null;
  for (let i = fixes.length - 1; i >= 0; i--) {
    const f = fixes[i];
    if (f.accuracy != null && f.accuracy > maxAccuracyM) continue;
    const st = routeStatus(distToRouteM(routeIndex, f), f.accuracy, s);
    if (st === 'onzeker') { if (sinceAt == null) nieuwsteOnzeker ??= f.ts; continue; }
    if (st === 'op') break;
    if (sinceAt == null && nieuwsteOnzeker != null && nieuwsteOnzeker - f.ts > 2 * offRouteMinutes * 60000) return none;
    sinceAt = f.ts;
  }
  if (sinceAt == null) return none;
  const n = Math.max(0, Math.floor((now - sinceAt) / (offRouteMinutes * 60000)));
  return { due: n > alreadySent, sinceAt, n };
}
