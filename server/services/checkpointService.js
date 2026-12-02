import { parseGpx } from '../geo/gpx.js';
import { buildOverpassQuery, routeBbox, buildGraph } from '../geo/osm.js';
import { findJunctions } from '../geo/junctions.js';
import { haversineM, distPointSegmentM, polylineLengths } from '../geo/geo.js';
import { HttpError } from './hikeService.js';

const fail = (status, message) => { throw new HttpError(status, message); };
const SNAP_M = 25;
const CP_LOCKED = 'Checkpoints kunnen alleen in concept worden aangepast';

/** Afstand langs de route tot de projectie van p op de polyline. */
export function routeDistance(route, p) {
  if (!route?.length) return 0;
  if (route.length === 1) return 0;
  const cum = polylineLengths(route);
  let best = { dist: Infinity, d: 0 };
  for (let i = 1; i < route.length; i++) {
    const { dist, t } = distPointSegmentM(p, route[i - 1], route[i]);
    if (dist < best.dist) best = { dist, d: cum[i - 1] + t * (cum[i] - cum[i - 1]) };
  }
  return best.d;
}

const coord = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const readLatLon = (body = {}) => {
  const lat = coord(body.lat), lon = coord(body.lon);
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) fail(400, 'Ongeldige coördinaten');
  return { lat, lon };
};

export function createCheckpointService({ repo, now, fetchOverpass }) {
  const cache = new Map(); // hikeId -> {json, graph}
  const getHike = (id) => repo.getHike(Number(id)) ?? fail(404, 'Niet gevonden');
  const conceptHike = (id) => {
    const h = getHike(id);
    if (h.status !== 'concept') fail(409, CP_LOCKED);
    return h;
  };
  const renumber = (hikeId) => {
    const cps = repo.listCheckpoints(hikeId)
      .sort((a, b) => (a.routeDistanceM ?? 0) - (b.routeDistanceM ?? 0) || a.id - b.id);
    // eerst tijdelijk negatief om eventuele unieke (hike_id, seq)-constraints te ontwijken
    cps.forEach((c, i) => repo.updateCheckpoint(c.id, { seq: -1 - i }));
    cps.forEach((c, i) => repo.updateCheckpoint(c.id, { seq: i }));
  };
  const snapNode = (hikeId, p) => {
    const graph = cache.get(hikeId)?.graph;
    if (!graph) return null;
    let best = null;
    for (const [id, n] of graph.nodes) {
      const d = haversineM(p, n);
      if (d <= SNAP_M && (!best || d < best.d)) best = { id, lat: n.lat, lon: n.lon, d };
    }
    return best;
  };
  const getCp = (id) => {
    const cp = repo.getCheckpoint(Number(id)) ?? fail(404, 'Niet gevonden');
    return { cp, hike: conceptHike(cp.hikeId) };
  };

  return {
    uploadGpx(hikeId, text, actor) {
      const hike = getHike(hikeId);
      if (hike.status !== 'concept') fail(409, 'Route kan alleen in concept worden aangepast');
      const xml = String(text ?? '').replace(/^﻿/, '').trimStart();
      let parsed;
      try { parsed = parseGpx(xml); } catch (e) { fail(400, e.message); }
      repo.transaction(() => {
        const cleared = repo.listCheckpoints(hike.id).length;
        repo.setRoute(hike.id, parsed.points, parsed.lengthM);
        repo.replaceCheckpoints(hike.id, []);
        repo.log(hike.id, actor, 'route.upload',
          { name: parsed.name, points: parsed.points.length, lengthM: parsed.lengthM, clearedCheckpoints: cleared }, now());
      });
      cache.delete(hike.id);
      return { points: parsed.points.length, lengthM: parsed.lengthM };
    },

    async compute(hikeId, actor) {
      const hike = conceptHike(hikeId);
      if (!hike.route?.length) fail(400, 'Upload eerst een route');
      let json;
      try { json = await fetchOverpass(buildOverpassQuery(routeBbox(hike.route, 100))); } catch (e) { fail(502, e.message); }
      const cps = findJunctions(hike.route, json,
        { matchToleranceM: hike.settings.matchToleranceM, mergeM: hike.settings.mergeM });
      const fresh = conceptHike(hike.id); // status kan tijdens await gewijzigd zijn
      cache.set(fresh.id, { json, graph: buildGraph(json) });
      repo.transaction(() => {
        repo.replaceCheckpoints(fresh.id, cps.map((c, i) => ({ ...c, seq: i })));
        renumber(fresh.id);
        repo.log(fresh.id, actor, 'checkpoints.compute', { count: cps.length }, now());
      });
      return { count: cps.length };
    },

    add(hikeId, body = {}, actor) {
      const hike = conceptHike(hikeId);
      let p = readLatLon(body), source = 'manual', osmNodeId = null;
      if (body.snap) {
        const n = snapNode(hike.id, p);
        if (n) { p = { lat: n.lat, lon: n.lon }; source = 'osm-node'; osmNodeId = n.id; }
      }
      return repo.transaction(() => {
        const id = repo.addCheckpoint(hike.id, { seq: 1e6, ...p, routeDistanceM: routeDistance(hike.route, p), source, osmNodeId });
        renumber(hike.id);
        repo.log(hike.id, actor, 'checkpoint.add', { id, ...p, source, osmNodeId }, now());
        return { id };
      });
    },

    move(id, body = {}, actor) {
      const { cp, hike } = getCp(id);
      const p = readLatLon(body);
      repo.transaction(() => {
        repo.updateCheckpoint(cp.id, { ...p, routeDistanceM: routeDistance(hike.route, p), source: 'manual', osmNodeId: null });
        renumber(hike.id);
        repo.log(hike.id, actor, 'checkpoint.move', { id: cp.id, from: { lat: cp.lat, lon: cp.lon }, to: p }, now());
      });
    },

    remove(id, actor) {
      const { cp, hike } = getCp(id);
      repo.transaction(() => {
        repo.deleteCheckpoint(cp.id);
        renumber(hike.id);
        repo.log(hike.id, actor, 'checkpoint.delete', { id: cp.id, seq: cp.seq, lat: cp.lat, lon: cp.lon }, now());
      });
    },
  };
}
