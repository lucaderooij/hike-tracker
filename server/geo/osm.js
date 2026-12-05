// OSM-wegen: Overpass-query, classificatie, privéterrein en graaf.

const EXCLUDED_HIGHWAY = new Set(['construction', 'proposed', 'platform', 'corridor', 'elevator', 'abandoned', 'razed']);
const NO_ACCESS = new Set(['private', 'no', 'customers', 'delivery']);
const UNCOUNTABLE_SERVICE = new Set(['driveway', 'parking_aisle', 'drive-through', 'emergency_access']);
const FOOT_OK = new Set(['yes', 'designated', 'permissive']);
// R12: voetgangers-/fietsinfrastructuur die bij een weg hoort (stoep, oversteek, middengeleider) is nooit een zijarm
const ROADSIDE = { footway: new Set(['sidewalk', 'crossing', 'traffic_island']), cycleway: new Set(['crossing', 'sidewalk', 'traffic_island']), path: new Set(['crossing', 'sidewalk']) };
export const isRoadside = (t = {}) => Object.entries(ROADSIDE).some(([k, v]) => v.has(t[k]))
  || (['footway', 'cycleway', 'path'].includes(t.highway) && t.crossing !== undefined && t.crossing !== 'no');
const RANK = { countable: 2, uncountable: 1, excluded: 0 };

export function buildOverpassQuery({ south, west, north, east }) {
  const b = `(${south},${west},${north},${east})`;
  const priv = ['landuse', 'leisure', 'amenity', 'barrier']
    .flatMap((k) => [`way["access"~"^(private|no)$"]["${k}"]${b};`, `relation["access"~"^(private|no)$"]["${k}"]${b};`])
    .join('');
  return `[out:json][timeout:60];(way["highway"]${b};${priv});out geom;`;
}

export function routeBbox(points, bufferM = 100) {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const { lat, lon } of points) {
    south = Math.min(south, lat); north = Math.max(north, lat);
    west = Math.min(west, lon); east = Math.max(east, lon);
  }
  const dLat = bufferM / 111320;
  const dLon = bufferM / (111320 * Math.cos(((south + north) / 2) * Math.PI / 180));
  return { south: south - dLat, west: west - dLon, north: north + dLat, east: east + dLon };
}

/** Ronde 2 Taak 1: fout met foutsoort (`kind`) en technische oorzaak (`detail`). */
export class OverpassError extends Error {
  constructor(kind, detail) {
    super('Kaartdata (Overpass) niet bereikbaar');
    this.kind = kind; this.detail = detail;
  }
}
const OVERLOADED = new Set([429, 502, 503, 504]);

export async function fetchOverpass(url, query) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'HikeTracker/1.0 (self-hosted scouting app)',
        Accept: 'application/json',
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(90000),
    });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw Object.assign(new OverpassError(timeout ? 'time-out' : 'geen-verbinding', `${url}: ${err?.cause?.message ?? err?.message}`), { cause: err });
  }
  if (!res.ok) throw new OverpassError(OVERLOADED.has(res.status) ? 'overbelast' : 'storing', `${url}: HTTP ${res.status}`);
  let text;
  try { text = res.text ? await res.text() : JSON.stringify(await res.json()); } catch (err) {
    throw Object.assign(new OverpassError(err instanceof SyntaxError ? 'storing' : 'geen-verbinding', `${url}: ${err.message}`), { cause: err });
  }
  try { return JSON.parse(text); } catch {
    const m = /runtime error[^<]*/i.exec(text);
    if (m) throw new OverpassError(/timed out/i.test(m[0]) ? 'time-out' : 'storing', `${url}: ${m[0].trim()}`);
    throw new OverpassError('storing', `${url}: geen geldige JSON`);
  }
}

// Uitbreiding Taak 16: publieke Overpass-servers in deze volgorde. Geen maps.mail.ru: dat zou het hikegebied aan VK
// verraden (DECISIONS, Taak 15).
export const OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'];
/** Ronde 2 Taak 1: wachttijd vóór poging 2, 3, 4 (oplopend). */
export const OVERPASS_WAITS_MS = [10_000, 30_000, 60_000];
const KIND_RANK = ['overbelast', 'time-out', 'storing', 'geen-verbinding']; // bij meerdere fouten de meest "hoopvolle"

/**
 * Probeert per poging de endpoints na elkaar (HTML, geen `elements` of foutmelding in `remark` = mislukt). Faalt een hele
 * ronde, dan wachten (oplopend) en opnieuw, tot `retries` extra pogingen op zijn. Daarna OverpassError met `kind` en `detail`.
 * opts: { retries = 3, waitMs (getal of lijst, standaard OVERPASS_WAITS_MS), onAttempt(attempt, max), onWait(ms, nextAttempt), sleep }.
 */
export async function fetchOverpassAny(query, urls = OVERPASS_ENDPOINTS, opts = {}) {
  const { retries = 3, waitMs = OVERPASS_WAITS_MS, onAttempt, onWait,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  const max = retries + 1;
  let errs = [];
  for (let attempt = 1; attempt <= max; attempt++) {
    if (attempt > 1) {
      const ms = Array.isArray(waitMs) ? waitMs[Math.min(attempt - 2, waitMs.length - 1)] : waitMs;
      onWait?.(ms, attempt);
      if (ms > 0) await sleep(ms);
    }
    onAttempt?.(attempt, max);
    errs = [];
    for (const url of urls) {
      try {
        const json = await fetchOverpass(url, query);
        if (!Array.isArray(json?.elements)) throw new OverpassError('storing', `${url}: geen elements in antwoord`);
        if (/error|timed out/i.test(json.remark ?? '')) {
          throw new OverpassError(/timed out/i.test(json.remark) ? 'time-out' : 'storing', `${url}: ${json.remark}`);
        }
        return json;
      } catch (e) {
        const err = e instanceof OverpassError ? e : new OverpassError('storing', `${url}: ${e.message}`);
        errs.push(err);
        console.warn(`Overpass poging ${attempt}/${max} ${url} faalde (${err.kind}): ${err.detail}`);
      }
    }
  }
  const kind = KIND_RANK.find((k) => errs.some((e) => e.kind === k)) ?? 'storing';
  throw new OverpassError(kind, errs.map((e) => e.detail).join(' | '));
}

/** Ronde 2 Taak 1: alleen de elementen (wegen, relaties) waarvan de geometrie de bbox raakt (zoals Overpass met die bbox). */
export function clipToBbox(json, { south, west, north, east }) {
  const segHits = (g) => {
    if (!g?.length) return false;
    for (let i = 0; i < g.length; i++) {
      const a = g[i], b = g[i + 1] ?? a;
      if (Math.max(a.lat, b.lat) >= south && Math.min(a.lat, b.lat) <= north
        && Math.max(a.lon, b.lon) >= west && Math.min(a.lon, b.lon) <= east) return true;
    }
    return false;
  };
  const hits = (el) => (el.type === 'relation' ? (el.members ?? []).some((m) => segHits(m.geometry)) : segHits(el.geometry));
  return { ...json, elements: (json?.elements ?? []).filter(hits) };
}

export function classifyWay(tags = {}) {
  if (EXCLUDED_HIGHWAY.has(tags.highway) || tags.area === 'yes' || tags.indoor === 'yes') return 'excluded';
  const footOk = FOOT_OK.has(tags.foot);
  if ((!footOk && NO_ACCESS.has(tags.access)) || NO_ACCESS.has(tags.foot) || UNCOUNTABLE_SERVICE.has(tags.service)
    || tags.private === 'yes' || isRoadside(tags)) return 'uncountable';
  return 'countable';
}

function isPrivateArea(el) {
  const t = el.tags ?? {};
  return (t.access === 'private' || t.access === 'no') && (t.landuse || t.leisure || t.amenity || t.barrier) && !t.highway;
}

const closed = (g) => g && g.length >= 4 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;

/** @returns {Array<Array<{lat,lon}>>} ringen (polygonen) van privéterrein */
export function privateAreas(json) {
  const out = [];
  for (const el of json?.elements ?? []) {
    if (!isPrivateArea(el)) continue;
    if (el.type === 'way' && closed(el.geometry)) out.push(el.geometry);
    if (el.type === 'relation') {
      for (const m of el.members ?? []) if (m.role === 'outer' && m.geometry?.length >= 3) out.push(m.geometry);
    }
  }
  return out;
}

export function pointInPolygon({ lat, lon }, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.lat > lat) !== (b.lat > lat) && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

export function midpoint(geom) {
  // middelpunt langs de lijn (planaire benadering is voldoende op deze schaal)
  const seg = [];
  let total = 0;
  for (let i = 1; i < geom.length; i++) {
    const d = Math.hypot(geom[i].lat - geom[i - 1].lat, (geom[i].lon - geom[i - 1].lon) * Math.cos(geom[i].lat * Math.PI / 180));
    seg.push(d); total += d;
  }
  let half = total / 2;
  for (let i = 0; i < seg.length; i++) {
    if (half <= seg[i] && seg[i] > 0) {
      const f = half / seg[i];
      return { lat: geom[i].lat + f * (geom[i + 1].lat - geom[i].lat), lon: geom[i].lon + f * (geom[i + 1].lon - geom[i].lon) };
    }
    half -= seg[i];
  }
  return geom[0];
}

export const EXPLICIT_OK = (t) => t.access === 'yes' || t.access === 'permissive' || t.foot === 'yes' || t.foot === 'designated';

export function buildGraph(json) {
  const areas = privateAreas(json);
  const nodes = new Map(), adj = new Map(), ways = new Map();
  const addArm = (from, to, wayId, cls) => {
    if (!adj.has(from)) adj.set(from, []);
    const arms = adj.get(from);
    const ex = arms.find((a) => a.neighbor === to);
    if (!ex) arms.push({ neighbor: to, wayId, cls });
    else if (RANK[cls] > RANK[ex.cls]) { ex.wayId = wayId; ex.cls = cls; }
  };
  for (const el of json?.elements ?? []) {
    if (el.type !== 'way' || !el.tags?.highway || !el.nodes || !el.geometry) continue;
    let cls = classifyWay(el.tags);
    if (cls === 'excluded') continue;
    if (cls === 'countable' && areas.length && !EXPLICIT_OK(el.tags)) {
      const mid = midpoint(el.geometry);
      if (areas.some((r) => pointInPolygon(mid, r))) cls = 'uncountable';
    }
    ways.set(el.id, { id: el.id, tags: el.tags, nodeIds: el.nodes, cls });
    el.nodes.forEach((id, i) => { if (el.geometry[i]) nodes.set(id, { lat: el.geometry[i].lat, lon: el.geometry[i].lon }); });
    for (let i = 1; i < el.nodes.length; i++) {
      const a = el.nodes[i - 1], b = el.nodes[i];
      if (a === b) continue;
      addArm(a, b, el.id, cls); addArm(b, a, el.id, cls);
    }
  }
  return { nodes, adj, ways };
}
