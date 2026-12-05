// Na ronde 3 (opdracht D): afstrepen dat zich per locatie aanpast aan de GPS-nauwkeurigheid (instelling gpsAdaptief).
// Pure functies; staat gpsAdaptief uit of ontbreekt accuracy, dan exact de vaste waarden van vóór deze wijziging.
// accuracy ≈ 68 %-straal (Android/iOS). Typisch goede fix 4–10 m → tot A_REF_M geen extra ruimte.
export const A_REF_M = 10;
export const K = 1; // elke meter onnauwkeuriger dan A_REF_M geeft 1 m extra straal
export const R_MAX_M = 25; // bovengrens: min(25 m, 2 × radiusM), nooit kleiner dan radiusM (= de waarschuwingsgrens van het GPS-advies)

const aan = (s, a) => s?.gpsAdaptief === true && typeof a === 'number' && Number.isFinite(a);

/** Extra afstreepruimte (m) bovenop radiusM (of de eigen hitRadiusM van een checkpoint). 0 als uit. */
export function extraStraal(a, s) {
  if (!aan(s, a)) return 0;
  const rMax = Math.max(s.radiusM, Math.min(R_MAX_M, 2 * s.radiusM));
  return Math.min(rMax, s.radiusM + K * Math.max(0, a - A_REF_M)) - s.radiusM;
}

/** Effectieve afstreepstraal r(a) = clamp(radiusM + k·max(0, a − aRef), radiusM, max(radiusM, min(25, 2·radiusM))). */
export const straalVoor = (a, s) => s.radiusM + extraStraal(a, s);

/** Routematch: toelating én maxDistM. Uit: 2·tol. Aan: clamp(a + tol, 2·tol, 3·tol). */
export function matchTolVoor(a, s) {
  const tol = s.matchToleranceM;
  if (!aan(s, a)) return 2 * tol;
  return Math.min(3 * tol, Math.max(2 * tol, a + tol));
}

/** Telt een fix op afstand d van de route als "van de route"? Uit: d > offRouteM. Aan: d − a > offRouteM. */
export const vanRoute = (d, a, s) => (aan(s, a) ? d - a : d) > s.offRouteM;

/**
 * Drie toestanden voor de melding "van de route": 'van' (d − a > offRouteM; uit: d > offRouteM), 'op' (d ≤ offRouteM) of,
 * alleen als aan, 'onzeker' (d > offRouteM maar d − a ≤ offRouteM): zo'n fix telt niet mee — hij start de teller niet en zet hem
 * ook niet terug.
 */
export function routeStatus(d, a, s) {
  if (d <= s.offRouteM) return 'op';
  return vanRoute(d, a, s) ? 'van' : 'onzeker';
}
