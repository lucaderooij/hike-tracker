// Ronde 2 Taak 1: één ophaalpunt voor OSM-data per hike (route + 1500 m), opgeslagen in osm_cache.
// Kruispunten (knippen naar route + 100 m) en het wegennet lezen allebei hieruit; een kopie met dezelfde route hergebruikt
// de cache. Taak 1c kan hier een lokale bron vóór Overpass inpluggen.
import { buildOverpassQuery, routeBbox } from '../geo/osm.js';

export const OSM_BUFFER_M = 1500;

export function createOsmData({ repo, fetchOverpass, now = Date.now }) {
  const inflight = new Map(); // bboxKey -> Promise<json>
  const bboxKey = (route) => JSON.stringify(routeBbox(route, OSM_BUFFER_M));

  /** opts: { onAttempt, onWait } (doorgegeven aan fetchOverpass); geeft Overpass-JSON. */
  async function forRoute(route, opts = {}) {
    const key = bboxKey(route);
    const hit = repo.getOsmCache(key);
    if (hit) return JSON.parse(hit);
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      const json = await fetchOverpass(buildOverpassQuery(JSON.parse(key)), opts);
      repo.setOsmCache(key, JSON.stringify(json), now());
      return json;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  return { forRoute, bboxKey, cached: (route) => repo.getOsmCache(bboxKey(route)) != null };
}
