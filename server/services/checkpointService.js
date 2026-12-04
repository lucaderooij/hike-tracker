import { parseGpx } from '../geo/gpx.js';
import { buildOverpassQuery, routeBbox, buildGraph } from '../geo/osm.js';
import { findJunctions } from '../geo/junctions.js';
import { haversineM, distPointSegmentM, polylineLengths } from '../geo/geo.js';
import { HttpError } from './hikeService.js';

const fail = (status, message) => { throw new HttpError(status, message); };
const SNAP_M = 25;
const CP_LOCKED = 'Checkpoints kunnen alleen in concept worden aangepast';

/** Alle projecties van p op de route: {d (langs route), dist}, gesorteerd op d. */
export function routeCandidates(route, p, toleranceM = 12) {
  if (!route?.length || route.length === 1) return [{ d: 0, dist: route?.length ? haversineM(p, route[0]) : 0 }];
  const cum = polylineLengths(route);
  const all = [];
  for (let i = 1; i < route.length; i++) {
    const { dist, t } = distPointSegmentM(p, route[i - 1], route[i]);
    all.push({ d: cum[i - 1] + t * (cum[i] - cum[i - 1]), dist });
  }
  const best = Math.min(...all.map((c) => c.dist));
  // Opeenvolgende segmenten binnen de tolerantie vormen één passage; per passage de dichtstbijzijnde projectie.
  const out = [];
  let group = null;
  for (const c of all) {
    if (c.dist <= best + toleranceM) {
      if (!group) { group = c; out.push(c); } else if (c.dist < group.dist) { out[out.length - 1] = c; group = c; }
    } else group = null;
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * Passage-bewuste afstand langs de route.
 * - near: kies de kandidaat het dichtst bij deze routeafstand (verplaatsen).
 * - after: eerste kandidaat ná deze routeafstand (toevoegen met afterSeq).
 * - anders: vroegste kandidaat, behalve bij een rondroute (start binnen radiusM van finish) als p binnen
 *   radiusM van de finish ligt: dan de volledige lengte.
 */
export function routeDistance(route, p, { toleranceM = 12, radiusM = 15, near, after } = {}) {
  const cands = routeCandidates(route, p, toleranceM);
  if (near != null) return cands.reduce((a, c) => (Math.abs(c.d - near) < Math.abs(a.d - near) ? c : a)).d;
  if (after != null) return (cands.find((c) => c.d > after) ?? cands.at(-1)).d;
  if (route?.length > 1 && haversineM(route[0], route.at(-1)) <= radiusM && haversineM(p, route.at(-1)) <= radiusM) {
    return polylineLengths(route).at(-1);
  }
  return cands[0].d;
}

const coord = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const readLatLon = (body = {}) => {
  const lat = coord(body.lat), lon = coord(body.lon);
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) fail(400, 'Ongeldige coördinaten');
  return { lat, lon };
};

/** Uitbreiding Taak 12: null wist het label; anders 1–40 tekens (getrimd). */
const readTechniqueLabel = (v) => {
  if (v === null) return null;
  if (typeof v !== 'string' || v.trim().length < 1 || v.trim().length > 40) fail(400, 'Naam van de routetechniek moet 1 tot 40 tekens zijn');
  return v.trim();
};

export function createCheckpointService({ repo, now, fetchOverpass }) {
  const cache = new Map(); // hikeId -> graph
  const opts = (h) => ({ toleranceM: h.settings?.matchToleranceM ?? 12, radiusM: h.settings?.radiusM ?? 15 });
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
    // Uitbreiding Taak 12: een routetechniek kan niet op het eerste checkpoint eindigen.
    cps.forEach((c, i) => repo.updateCheckpoint(c.id, i === 0 && c.techniqueLabel ? { seq: i, techniqueLabel: null } : { seq: i }));
  };
  const snapNode = (hikeId, p) => {
    const graph = cache.get(hikeId);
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
    /** Vergeet de gecachte Overpass-graaf (bij verwijderen van een hike). */
    forget(hikeId) { cache.delete(Number(hikeId)); },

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
      if (fresh.routeLengthM !== hike.routeLengthM || fresh.route?.length !== hike.route.length) {
        fail(409, 'Route is intussen gewijzigd, bereken opnieuw');
      }
      cache.set(fresh.id, buildGraph(json));
      repo.transaction(() => {
        repo.replaceCheckpoints(fresh.id, cps.map((c, i) => ({ ...c, seq: i })));
        renumber(fresh.id);
        repo.log(fresh.id, actor, 'checkpoints.compute', { count: cps.length }, now());
      });
      return { count: cps.length };
    },

    add(hikeId, body = {}, actor) {
      const hike = conceptHike(hikeId);
      if (!hike.route?.length) fail(400, 'Upload eerst een route');
      let p = readLatLon(body), source = 'manual', osmNodeId = null;
      let after;
      if (body.afterSeq != null) {
        if (!Number.isInteger(body.afterSeq)) fail(400, 'Ongeldige afterSeq');
        const ref = repo.listCheckpoints(hike.id).find((c) => c.seq === body.afterSeq) ?? fail(400, 'Ongeldige afterSeq');
        after = ref.routeDistanceM ?? 0;
      }
      if (body.snap) {
        const n = snapNode(hike.id, p);
        if (n) { p = { lat: n.lat, lon: n.lon }; source = 'osm-node'; osmNodeId = n.id; }
      }
      return repo.transaction(() => {
        const id = repo.addCheckpoint(hike.id, { seq: 1e6, ...p, routeDistanceM: routeDistance(hike.route, p, { ...opts(hike), after }), source, osmNodeId });
        renumber(hike.id);
        repo.log(hike.id, actor, 'checkpoint.add', { id, ...p, source, osmNodeId }, now());
        return { id };
      });
    },

    move(id, body = {}, actor) {
      const { cp, hike } = getCp(id);
      // Uitbreiding Taak 12: alleen het label van de routetechniek wijzigen (positie blijft).
      if (body.techniqueLabel !== undefined && body.lat === undefined && body.lon === undefined) {
        const label = readTechniqueLabel(body.techniqueLabel);
        if (label != null && cp.seq === 0) fail(400, 'Een routetechniek kan niet op het eerste checkpoint eindigen');
        repo.transaction(() => {
          repo.updateCheckpoint(cp.id, { techniqueLabel: label });
          repo.log(hike.id, actor, 'checkpoint.technique', { id: cp.id, seq: cp.seq, label }, now());
        });
        return;
      }
      const p = readLatLon(body);
      // Label en positie samen: beide toepassen (renumber wist het label als het checkpoint eerste wordt).
      const label = body.techniqueLabel !== undefined ? { techniqueLabel: readTechniqueLabel(body.techniqueLabel) } : {};
      repo.transaction(() => {
        repo.updateCheckpoint(cp.id, { ...p, ...label, routeDistanceM: routeDistance(hike.route, p, { ...opts(hike), near: cp.routeDistanceM ?? 0 }), source: 'manual', osmNodeId: null });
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
