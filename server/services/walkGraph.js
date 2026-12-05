// Loop- en fietsbaar OSM-wegennet per hike (Uitbreiding Taak 10b), opgeslagen in hike_graph.
// Eigen filter (los van de kruispuntdetectie in osm.js): privé/verboden wegen eruit, eenrichtingsverkeer telt niet.
import { routeBbox, privateAreas, midpoint, pointInPolygon, EXPLICIT_OK } from '../geo/osm.js';
import { haversineM } from '../geo/geo.js';
import { createOsmData, OSM_BUFFER_M } from './osmData.js';

export const GRAPH_BUFFER_M = OSM_BUFFER_M; // Ronde 2 Taak 1: zelfde gebied als osm_cache
const NOT_WALKABLE = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'construction', 'proposed', 'platform',
  'corridor', 'elevator', 'abandoned', 'razed', 'bus_guideway', 'raceway']);
const NO = new Set(['private', 'no']);
const FOOT_OK = new Set(['yes', 'designated', 'permissive']);
const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 600_000];

export function isWalkable(t = {}) {
  if (!t.highway || NOT_WALKABLE.has(t.highway) || t.area === 'yes') return false;
  if (NO.has(t.foot)) return false;
  if (NO.has(t.access) && !FOOT_OK.has(t.foot)) return false;
  return true;
}

/** Overpass-JSON → { nodes: [[lat, lon], …], edges: [[i, j, lengteM], …] } (ongericht). */
export function buildWalkGraph(json) {
  const index = new Map(), nodes = [], edges = [], seen = new Set();
  const areas = privateAreas(json);
  // Weg binnen privéterrein (zelfde regel als osm.js buildGraph) telt niet, tenzij expliciet toegestaan.
  const onPrivate = (el) => areas.length > 0 && !EXPLICIT_OK(el.tags) && areas.some((r) => pointInPolygon(midpoint(el.geometry), r));
  const idx = (id, g) => {
    let i = index.get(id);
    if (i === undefined) { i = nodes.length; index.set(id, i); nodes.push([g.lat, g.lon]); }
    return i;
  };
  for (const el of json?.elements ?? []) {
    if (el.type !== 'way' || !el.nodes || !el.geometry || !isWalkable(el.tags) || onPrivate(el)) continue;
    for (let k = 1; k < el.nodes.length; k++) {
      const ga = el.geometry[k - 1], gb = el.geometry[k];
      if (!ga || !gb || el.nodes[k - 1] === el.nodes[k]) continue;
      const a = idx(el.nodes[k - 1], ga), b = idx(el.nodes[k], gb);
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b, Math.round(haversineM(ga, gb) * 10) / 10]);
    }
  }
  return { nodes, edges };
}

/**
 * ensure(hikeId) → Promise<graph|null>: uit cache/DB, anders ophalen (max. één aanvraag tegelijk per hike);
 * bij een fout null en opnieuw proberen met oplopende wachttijd.
 */
export function createWalkGraph({ repo, fetchOverpass, osmData, now = Date.now, setTimer = setTimeout }) {
  // Ronde 2 Taak 1: data via osmData (osm_cache), gedeeld met de kruispuntberekening.
  const osm = osmData ?? (fetchOverpass ? createOsmData({ repo, fetchOverpass, now }) : null);
  const cache = new Map(), inflight = new Map(), retry = new Map();

  const bboxOf = (hike) => JSON.stringify(routeBbox(hike.route, GRAPH_BUFFER_M));

  const load = (hike) => {
    const c = cache.get(hike.id);
    const bbox = bboxOf(hike);
    if (c && c.bbox === bbox) return c.graph;
    const row = repo.getHikeGraph(hike.id);
    if (!row || row.bboxJson !== bbox) return null;
    const graph = JSON.parse(row.json);
    cache.set(hike.id, { bbox, graph });
    return graph;
  };

  const fetchNow = (hike) => {
    if (inflight.has(hike.id)) return inflight.get(hike.id);
    const bboxJson = bboxOf(hike);
    const p = (async () => {
      try {
        const json = await osm.forRoute(hike.route);
        const graph = buildWalkGraph(json);
        repo.setHikeGraph(hike.id, JSON.stringify(graph), bboxJson, now());
        cache.set(hike.id, { bbox: bboxJson, graph });
        retry.delete(hike.id);
        return graph;
      } catch (e) {
        const n = retry.get(hike.id)?.n ?? 0;
        const wait = BACKOFF_MS[Math.min(n, BACKOFF_MS.length - 1)];
        console.warn(`Wegennet hike ${hike.id} niet opgehaald (${e.message}); opnieuw over ${wait / 1000} s`);
        const timer = setTimer(() => {
          // Hike niet meer actief: geen achtergrondpoging meer; een navigate-aanvraag haalt zo nodig zelf op.
          if (repo.getHike(hike.id)?.status !== 'active') { retry.delete(hike.id); return; }
          retry.get(hike.id).due = true; ensure(hike.id);
        }, wait);
        timer?.unref?.();
        retry.set(hike.id, { n: n + 1, due: false });
        return null;
      } finally { inflight.delete(hike.id); }
    })();
    inflight.set(hike.id, p);
    return p;
  };

  function ensure(hikeId) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike?.route?.length || !osm) return Promise.resolve(null);
    const g = load(hike);
    if (g) return Promise.resolve(g);
    const r = retry.get(hike.id);
    if (r && !r.due) return Promise.resolve(null); // wacht op de volgende poging
    return fetchNow(hike);
  }

  /** Synchrone blik: alleen wat al opgeslagen is. */
  const get = (hikeId) => { const hike = repo.getHike(Number(hikeId)); return hike?.route?.length ? load(hike) : null; };

  return { ensure, get };
}
