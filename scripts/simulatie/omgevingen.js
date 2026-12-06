// Ronde 4 Taak 3 (H9, M7): de zeven gebieden van de simulatiebank en het laden van hun fixtures.
// Een fixture (test/fixtures/omgevingen/<naam>.json) bevat wegen (Overpass-vorm, uit een kopie van osm.db), vlakken
// (landgebruik en gebouwen uit de Geofabrik-bestanden) en de vaste rondroute. Checkpoints worden bij het laden berekend met
// server/geo/junctions.js (zoals de app), dus ze volgen de echte code.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { findJunctions } from '../../server/geo/junctions.js';
import { routeIndex } from '../../server/geo/route.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FIXTURE_DIR = join(ROOT, 'test', 'fixtures', 'omgevingen');

/**
 * Gebieden. midden = middelpunt van het vak (± 1,5 × 1,5 km), provincie = Geofabrik-bestand voor vlakken.
 * soort = basisomgeving voor de ruis waar geen vlak iets anders zegt. gaten = slecht mobiel bereik in het hele gebied.
 */
export const OMGEVINGEN = [
  { nr: 1, naam: 'abcoude', titel: 'Abcoude (noordrand en Gein)', omgeving: 'dorp, open', soort: 'dorp', provincie: 'utrecht',
    midden: { lat: 52.2872, lon: 4.9651 }, gaten: false, rijbaan: true },
  { nr: 2, naam: 'veluwe', titel: 'Veluwe (bij Hoog Soeren)', omgeving: 'gemengd bos', soort: 'dorp', provincie: 'gelderland',
    midden: { lat: 52.2150, lon: 5.8692 }, gaten: false },
  { nr: 3, naam: 'ginkel', titel: 'Ginkelse heide (Ede)', omgeving: 'heide met bosranden', soort: 'open', provincie: 'gelderland',
    midden: { lat: 52.0360, lon: 5.7330 }, gaten: false },
  { nr: 4, naam: 'krimpenerwaard', titel: 'Krimpenerwaard (polder bij Haastrecht)', omgeving: 'weiland', soort: 'open', provincie: 'zuid-holland',
    midden: { lat: 51.9950, lon: 4.7920 }, gaten: false },
  { nr: 5, naam: 'zuid-limburg', titel: 'Zuid-Limburg (Vijlenerbos)', omgeving: 'heuvels, holle wegen, hellingbos', soort: 'dorp', provincie: 'limburg',
    midden: { lat: 50.7710, lon: 5.9750 }, gaten: false, holleWegen: true },
  { nr: 6, naam: 'rotterdam', titel: 'Rotterdam (Katendrecht, Kop van Zuid)', omgeving: 'stad met hoogbouw', soort: 'dorp', provincie: 'zuid-holland',
    midden: { lat: 51.8990, lon: 4.4900 }, gaten: false, rijbaan: true },
  { nr: 7, naam: 'drouwenerzand', titel: 'Drouwenerzand (Drenthe)', omgeving: 'bos en zand, slecht mobiel bereik', soort: 'dorp', provincie: 'drenthe',
    midden: { lat: 52.9530, lon: 6.7870 }, gaten: true },
];
export const HALF_M = 900; // vak = midden ± 900 m (1,8 km: ruimte voor afsnijden en verkeerd lopen rond een route van ± 1,5 km)

export function bboxVan({ lat, lon }, halfM = HALF_M) {
  const dLat = halfM / 111195, dLon = halfM / (111195 * Math.cos((lat * Math.PI) / 180));
  return { south: lat - dLat, west: lon - dLon, north: lat + dLat, east: lon + dLon };
}

const cache = new Map();
/** → { naam, nr, titel, soort, gaten, wegen (Overpass-vorm), vlakken: [{ soort, ring: [[lat, lon], …], hoogte? }], route: [{lat, lon}], checkpoints } */
export function laadOmgeving(naam) {
  if (cache.has(naam)) return cache.get(naam);
  const def = OMGEVINGEN.find((o) => o.naam === naam);
  if (!def) throw new Error(`onbekende omgeving ${naam}`);
  const fx = JSON.parse(readFileSync(join(FIXTURE_DIR, `${naam}.json`), 'utf8'));
  const route = fx.route.map(([lat, lon]) => ({ lat, lon }));
  const checkpoints = findJunctions(route, fx.wegen, { matchToleranceM: 12, mergeM: 5 });
  const o = { ...def, bbox: fx.bbox, wegen: fx.wegen, vlakken: fx.vlakken, route, routeLengthM: routeIndex(route).cum.at(-1), checkpoints, bron: fx.bron };
  cache.set(naam, o);
  return o;
}
