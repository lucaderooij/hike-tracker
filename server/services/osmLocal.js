// Ronde 2 Taak 1c: lokaal wegennet uit een Geofabrik .osm.pbf (F22).
// - importPbf: verwerkt het bestand (synchroon; draait in een worker thread) naar een APART SQLite-bestand.
// - openOsmDb: opzoeken per bbox → Overpass-vorm JSON (zelfde vorm als `out geom`, dus buildGraph/walkGraph ongewijzigd).
// - createOsmLocal: dekkingstoets tegen de .poly van dezelfde bron, status, bijwerken (download → worker → omschakelen).
import { rmSync, renameSync, statSync, statfsSync, mkdirSync, createWriteStream, openSync, closeSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { blobs, readBlob, readHeader, parseBlock, eachInGroup, parseWay, parseRel, tagsOf, eachNode, SORTED_FEATURE } from '../geo/pbf.js';
import { clipToBbox } from '../geo/osm.js';
import { vlakSoortVan, voegSamen, heeftVlakken, vlakkenRond, vereenvoudigVlak } from '../geo/landgebruik.js';
import { HttpError } from './hikeService.js';

// ---------- selectie: identiek aan buildOverpassQuery ----------
// way["highway"] + way/relation ["access"~"^(private|no)$"] met één van ["landuse"|"leisure"|"amenity"|"barrier"]
export const PRIV_KEYS = ['landuse', 'leisure', 'amenity', 'barrier'];
export const isPrivateTags = (t) => (t.access === 'private' || t.access === 'no') && PRIV_KEYS.some((k) => t[k] !== undefined);
/** 1 = highway, 2 = privéterrein, 0 = niet geselecteerd */
export const wayKind = (t) => (t.highway !== undefined ? 1 : isPrivateTags(t) ? 2 : 0);
export const relSelected = (t) => isPrivateTags(t);

// ---------- .poly (Geofabrik/Osmosis) en dekkingstoets ----------
/** → { name, rings: [{ hole, pts: [{lat, lon}] }] } */
export function parsePoly(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim());
  const rings = []; let i = 1, cur = null;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    if (l === 'END') { if (cur) { if (cur.pts.length < 3) throw new Error('poly: ring met te weinig punten'); rings.push(cur); cur = null; continue; } break; }
    if (!cur) { cur = { hole: l.startsWith('!'), pts: [] }; continue; }
    const [lon, lat] = l.split(/\s+/).map(Number);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error(`poly: ongeldige regel "${l}"`);
    cur.pts.push({ lat, lon });
  }
  if (cur || !rings.length || !rings.some((r) => !r.hole)) throw new Error('poly: ongeldig of leeg bestand');
  return { name: lines[0], rings };
}

const pip = (p, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
};
/** Even-oneven over alle ringen: binnen een buitenring en niet in een gat. */
export const pointInPoly = (p, poly) => poly.rings.reduce((n, r) => n + (pip(p, r.pts) ? 1 : 0), 0) % 2 === 1;

const orient = (a, b, c) => Math.sign((b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon));
const onSeg = (a, b, c) => Math.min(a.lon, b.lon) <= c.lon && c.lon <= Math.max(a.lon, b.lon) && Math.min(a.lat, b.lat) <= c.lat && c.lat <= Math.max(a.lat, b.lat);
function segCross(p1, p2, q1, q2) {
  const o1 = orient(p1, p2, q1), o2 = orient(p1, p2, q2), o3 = orient(q1, q2, p1), o4 = orient(q1, q2, p2);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSeg(p1, p2, q1)) || (o2 === 0 && onSeg(p1, p2, q2)) || (o3 === 0 && onSeg(q1, q2, p1)) || (o4 === 0 && onSeg(q1, q2, p2));
}

/**
 * Exacte toets: de hele bbox ligt binnen het gegevensgebied. Alle vier hoeken binnen én geen polygoonrand raakt of
 * snijdt de bbox (een rand die de rechthoek in gaat, heeft een eindpunt erin of snijdt een zijde). Grens = niet gedekt.
 */
export function bboxInPoly({ south, west, north, east }, poly) {
  const c = [{ lat: south, lon: west }, { lat: south, lon: east }, { lat: north, lon: east }, { lat: north, lon: west }];
  if (!c.every((p) => pointInPoly(p, poly))) return false;
  const inRect = (p) => p.lat >= south && p.lat <= north && p.lon >= west && p.lon <= east;
  for (const { pts } of poly.rings) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (Math.max(a.lat, b.lat) < south || Math.min(a.lat, b.lat) > north || Math.max(a.lon, b.lon) < west || Math.min(a.lon, b.lon) > east) continue;
      if (inRect(a) || inRect(b)) return false;
      for (let k = 0; k < 4; k++) if (segCross(a, b, c[k], c[(k + 1) % 4])) return false;
    }
  }
  return true;
}

// ---------- import ----------
class F64List { // groeiende lijst knoop-id's zonder losse JS-objecten
  constructor() { this.chunks = []; this.cur = new Float64Array(1 << 20); this.n = 0; this.len = 0; }
  push(v) { if (this.n === this.cur.length) { this.chunks.push(this.cur); this.cur = new Float64Array(1 << 20); this.n = 0; } this.cur[this.n++] = v; this.len++; }
  toSortedUnique() {
    const all = new Float64Array(this.len); let o = 0;
    for (let i = 0; i < this.chunks.length; i++) { all.set(this.chunks[i], o); o += this.chunks[i].length; this.chunks[i] = null; }
    all.set(this.cur.subarray(0, this.n), o); this.cur = null; this.chunks = [];
    all.sort();
    let u = 0; for (let i = 0; i < all.length; i++) if (i === 0 || all[i] !== all[u - 1]) all[u++] = all[i];
    return all.subarray(0, u);
  }
}
function bsearch(arr, v) { let lo = 0, hi = arr.length - 1; while (lo <= hi) { const m = (lo + hi) >>> 1; const x = arr[m]; if (x === v) return m; if (x < v) lo = m + 1; else hi = m - 1; } return -1; }
const f64 = (b) => new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const i32 = (b) => new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

const SCHEMA = `
  CREATE TABLE osm_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE osm_way (id INTEGER PRIMARY KEY, kind INTEGER NOT NULL, tags TEXT NOT NULL, nodes BLOB NOT NULL, coords BLOB NOT NULL);
  CREATE VIRTUAL TABLE osm_way_rt USING rtree(id, minlat, maxlat, minlon, maxlon);
  CREATE TABLE osm_rel (id INTEGER PRIMARY KEY, tags TEXT NOT NULL, members TEXT NOT NULL);
  CREATE VIRTUAL TABLE osm_rel_rt USING rtree(id, minlat, maxlat, minlon, maxlon);
  CREATE TABLE vlak (id INTEGER PRIMARY KEY, soort TEXT NOT NULL, minlat REAL, minlon REAL, maxlat REAL, maxlon REAL, ring TEXT NOT NULL);`;

/**
 * Verwerkt `pbfPath` naar een nieuw SQLite-bestand `out` (bestaat het al, dan wordt het vervangen).
 * Drie passes: (1) alle blokken → geselecteerde wegen/relaties; (2) way-blokken → lidwegen van privé-relaties;
 * (3) node-blokken → coördinaten via merge-join (bestand op id gesorteerd: header-kenmerk Sort.Type_then_ID verplicht).
 * Luid falen: onbekende kenmerken, ongesorteerd bestand, ontbrekende knopen. → meta
 */
export function importPbf(pbfPath, { polyText, region, regionName, out, onProgress = () => {}, now = Date.now } = {}) {
  const poly = parsePoly(polyText); // eerst: een kapotte poly mag geen halve import opleveren
  const header = readHeader(pbfPath);
  if (!header.optionalFeatures.includes(SORTED_FEATURE)) {
    throw new Error(`PBF is niet op type en id gesorteerd (kenmerk ${SORTED_FEATURE} ontbreekt); gebruik een Geofabrik-bestand`);
  }
  const twPath = out + '.tw';
  for (const f of [out, twPath, out + '-journal', twPath + '-journal']) rmSync(f, { force: true });
  const db = new DatabaseSync(out);
  try {
    db.exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;');
    db.exec(`ATTACH '${twPath.replaceAll("'", "''")}' AS t; PRAGMA t.journal_mode=OFF; PRAGMA t.synchronous=OFF;
      CREATE TABLE t.tw (id INTEGER PRIMARY KEY, kind INTEGER, tags TEXT, refs BLOB);
      CREATE TABLE t.vw (id INTEGER PRIMARY KEY, soort TEXT, refs BLOB);
      CREATE TABLE t.vr (id INTEGER PRIMARY KEY, soort TEXT, leden TEXT);
      CREATE TABLE t.vl (id INTEGER PRIMARY KEY, refs BLOB);`);
    db.exec(SCHEMA);
    const insTw = db.prepare('INSERT OR IGNORE INTO t.tw VALUES (?,?,?,?)');
    const insRel = db.prepare('INSERT INTO osm_rel VALUES (?,?,?)');
    const need = new F64List();
    const nodeBlocks = [], wayBlocks = []; const memberWays = new Set();
    const stats = { highway: 0, prive: 0, relaties: 0, lidwegen: 0, knopen: 0, vlakken: 0, vlakkenWeg: 0 };
    // Ronde 5 Taak 4 (P7): landgebruik (gesloten ways en multipolygon-relaties, zoals maak-fixtures.js ze leest)
    const insVw = db.prepare('INSERT OR IGNORE INTO t.vw VALUES (?,?,?)');
    const insVr = db.prepare('INSERT OR IGNORE INTO t.vr VALUES (?,?,?)');
    const insVl = db.prepare('INSERT OR IGNORE INTO t.vl VALUES (?,?)');
    const vlakLeden = new Set();
    const refsBlob = (refs) => new Uint8Array(new Float64Array(refs).buffer);
    const putWay = (w, kind, tags) => {
      insTw.run(w.id, kind, JSON.stringify(tags), new Uint8Array(new Float64Array(w.refs).buffer));
      for (const r of w.refs) need.push(r);
    };

    // Pass 1
    db.exec('BEGIN');
    let fileSize = 1;
    for (const bl of blobs(pbfPath)) {
      fileSize = bl.fileSize;
      if (bl.type !== 'OSMData') continue;
      const blk = parseBlock(readBlob(bl));
      let hasNodes = false, hasWays = false;
      eachInGroup(blk, (f, a, b) => {
        if (f === 1 || f === 2) { hasNodes = true; return; }
        if (f === 3) {
          hasWays = true;
          const w = parseWay(blk, a, b); const tags = tagsOf(blk, w.keys, w.vals); const kind = wayKind(tags);
          if (kind) { kind === 1 ? stats.highway++ : stats.prive++; putWay(w, kind, tags); }
          const soort = w.refs.length >= 4 && w.refs[0] === w.refs.at(-1) ? vlakSoortVan(tags) : null;
          if (soort) { insVw.run(w.id, soort, refsBlob(w.refs)); for (const r of w.refs) need.push(r); }
        } else if (f === 4) {
          const r = parseRel(blk, a, b); const tags = tagsOf(blk, r.keys, r.vals);
          const soort = tags.type === 'multipolygon' ? vlakSoortVan(tags) : null;
          if (soort) {
            const leden = r.mem.filter((_, i) => r.types[i] === 1 && blk.str(r.roles[i]) !== 'inner');
            if (leden.length) { insVr.run(r.id, soort, JSON.stringify(leden)); for (const id of leden) vlakLeden.add(id); }
          }
          if (!relSelected(tags)) return;
          stats.relaties++;
          const members = r.mem.map((ref, i) => {
            const type = ['node', 'way', 'relation'][r.types[i]];
            if (!type) throw new Error(`PBF: onbekend lidtype ${r.types[i]} in relatie ${r.id}`);
            return { type, ref, role: blk.str(r.roles[i]) };
          });
          for (const m of members) if (m.type === 'way') memberWays.add(m.ref);
          insRel.run(r.id, JSON.stringify(tags), JSON.stringify(members));
        }
      });
      if (hasNodes) nodeBlocks.push({ ...bl, fd: undefined }); if (hasWays) wayBlocks.push({ ...bl, fd: undefined });
      onProgress({ fase: 'lezen', procent: Math.round((bl.offset / fileSize) * 45) });
    }
    db.exec('COMMIT');

    // Pass 2: lidwegen die zelf niet geselecteerd zijn (kind 0: alleen voor de geometrie van de relatie)
    const has = db.prepare('SELECT 1 FROM t.tw WHERE id = ?');
    const missing = new Set([...memberWays].filter((id) => !has.get(id)));
    const withFd = (list, fn) => { // blobs opnieuw lezen met een eigen bestandshandle
      const fd = openSync(pbfPath, 'r');
      try { list.forEach((bl, i) => fn({ ...bl, fd }, i)); } finally { closeSync(fd); }
    };
    if (missing.size || vlakLeden.size) {
      db.exec('BEGIN');
      withFd(wayBlocks, (bl, i) => {
        const blk = parseBlock(readBlob(bl));
        eachInGroup(blk, (f, a, b) => {
          if (f !== 3) return; const w = parseWay(blk, a, b);
          if (missing.has(w.id)) { stats.lidwegen++; putWay(w, 0, tagsOf(blk, w.keys, w.vals)); }
          if (vlakLeden.has(w.id)) { insVl.run(w.id, refsBlob(w.refs)); for (const r of w.refs) need.push(r); }
        });
        onProgress({ fase: 'lezen', procent: 45 + Math.round(((i + 1) / wayBlocks.length) * 10) });
      });
      db.exec('COMMIT');
    }

    // Pass 3: coördinaten (merge-join op gesorteerde id's)
    const ids = need.toSortedUnique();
    const lat = new Int32Array(ids.length), lon = new Int32Array(ids.length); const found = new Uint8Array(ids.length);
    let p = 0, lastId = -Infinity;
    const at = (id, la, lo) => {
      if (id <= lastId) throw new Error(`PBF: knopen niet op id gesorteerd (${id} na ${lastId})`);
      lastId = id;
      while (p < ids.length && ids[p] < id) p++;
      if (p < ids.length && ids[p] === id) { lat[p] = la; lon[p] = lo; found[p] = 1; }
    };
    withFd(nodeBlocks, (bl, i) => {
      const blk = parseBlock(readBlob(bl));
      eachInGroup(blk, (f, a, b) => { if (f === 1 || f === 2) eachNode(blk, f, a, b, at); });
      onProgress({ fase: 'knopen', procent: 55 + Math.round(((i + 1) / nodeBlocks.length) * 15) });
    });
    let nFound = 0; for (let i = 0; i < found.length; i++) nFound += found[i];
    if (nFound !== ids.length) throw new Error(`PBF: ${ids.length - nFound} knooppunten van wegen ontbreken in het bestand`);
    stats.knopen = nFound;

    // Afronden: tw → osm_way (+ R-tree); relaties krijgen de bbox van hun lidwegen
    const total = db.prepare('SELECT COUNT(*) AS n FROM t.tw').get().n || 1;
    const insWay = db.prepare('INSERT INTO osm_way VALUES (?,?,?,?,?)');
    const insRt = db.prepare('INSERT INTO osm_way_rt VALUES (?,?,?,?,?)');
    db.exec('BEGIN');
    let n = 0;
    for (const row of db.prepare('SELECT id, kind, tags, refs FROM t.tw').iterate()) {
      const refs = f64(row.refs);
      const c = new Int32Array(refs.length * 2);
      let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
      for (let k = 0; k < refs.length; k++) {
        const ix = bsearch(ids, refs[k]); // bestaat altijd (gecontroleerd hierboven)
        const y = lat[ix], x = lon[ix]; c[2 * k] = y; c[2 * k + 1] = x;
        if (y < a) a = y; if (y > b) b = y; if (x < cc) cc = x; if (x > d) d = x;
      }
      insWay.run(row.id, row.kind, row.tags, row.refs, new Uint8Array(c.buffer));
      if (row.kind && refs.length) insRt.run(row.id, a / 1e7, b / 1e7, cc / 1e7, d / 1e7);
      if (++n % 50000 === 0) onProgress({ fase: 'opslaan', procent: 70 + Math.round((n / total) * 28) });
    }
    const relRt = db.prepare('INSERT INTO osm_rel_rt VALUES (?,?,?,?,?)');
    const wayOf = db.prepare('SELECT coords FROM osm_way WHERE id = ?');
    for (const r of db.prepare('SELECT id, members FROM osm_rel').all()) {
      let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
      for (const m of JSON.parse(r.members)) {
        if (m.type !== 'way') continue; const w = wayOf.get(m.ref); if (!w) continue;
        const c = i32(w.coords);
        for (let k = 0; k < c.length; k += 2) { a = Math.min(a, c[k]); b = Math.max(b, c[k]); cc = Math.min(cc, c[k + 1]); d = Math.max(d, c[k + 1]); }
      }
      if (a !== Infinity) relRt.run(r.id, a / 1e7, b / 1e7, cc / 1e7, d / 1e7);
    }
    // vlakken: ring als JSON [[lat, lon], …] op 6 decimalen, met bbox
    const insVlak = db.prepare('INSERT INTO vlak (soort, minlat, minlon, maxlat, maxlon, ring) VALUES (?,?,?,?,?,?)');
    const r6 = (v) => Math.round(v / 10) / 1e6; // v in 1e-7 graden → 6 decimalen
    const vlakSoorten = {};
    const putVlak = (soort, refs) => {
      const ruw = []; for (const ref of refs) { const ix = bsearch(ids, ref); ruw.push([r6(lat[ix]), r6(lon[ix])]); }
      const ring = vereenvoudigVlak(soort, ruw); // < 200 m² weg (behalve hoogbouw), ring tot 2 m vereenvoudigd
      if (!ring) { stats.vlakkenWeg++; return; }
      let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
      for (const [y, x] of ring) { if (y < a) a = y; if (y > b) b = y; if (x < cc) cc = x; if (x > d) d = x; }
      insVlak.run(soort, a, cc, b, d, JSON.stringify(ring));
      vlakSoorten[soort] = (vlakSoorten[soort] ?? 0) + 1; stats.vlakken++;
    };
    for (const row of db.prepare('SELECT soort, refs FROM t.vw').iterate()) putVlak(row.soort, f64(row.refs));
    const lidOf = db.prepare('SELECT refs FROM t.vl WHERE id = ?');
    for (const row of db.prepare('SELECT soort, leden FROM t.vr').iterate()) {
      const delen = JSON.parse(row.leden).map((id) => lidOf.get(id)).filter(Boolean).map((l) => [...f64(l.refs)]);
      for (const ring of voegSamen(delen)) putVlak(row.soort, ring);
    }
    db.exec('CREATE INDEX vlak_min ON vlak (minlat, minlon)');
    const meta = { region, regionName: regionName ?? region, replicationTimestamp: header.replicationTimestamp,
      importedAt: now(), writingProgram: header.writingProgram, ...stats };
    const insMeta = db.prepare('INSERT INTO osm_meta VALUES (?,?)');
    insMeta.run('meta', JSON.stringify(meta));
    insMeta.run('poly', JSON.stringify(poly));
    insMeta.run('vlak', JSON.stringify({ soorten: vlakSoorten }));
    db.exec('COMMIT');
    db.exec('DETACH t');
    db.exec('PRAGMA journal_mode=DELETE');
    onProgress({ fase: 'opslaan', procent: 100 });
    return meta;
  } finally {
    try { db.close(); } catch { /* al dicht */ }
    rmSync(twPath, { force: true });
  }
}

// ---------- opzoeken ----------
/** Opent een osm.db (alleen-lezen). query(bbox) → Overpass-vorm JSON, geknipt op de bbox. */
export function openOsmDb(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const get = (k) => db.prepare('SELECT value FROM osm_meta WHERE key = ?').get(k)?.value;
    const meta = JSON.parse(get('meta')), poly = JSON.parse(get('poly'));
    const waysQ = db.prepare(`SELECT w.* FROM osm_way_rt rt JOIN osm_way w ON w.id = rt.id
      WHERE rt.maxlat >= ? AND rt.minlat <= ? AND rt.maxlon >= ? AND rt.minlon <= ? ORDER BY w.id`);
    const relsQ = db.prepare(`SELECT r.* FROM osm_rel_rt rt JOIN osm_rel r ON r.id = rt.id
      WHERE rt.maxlat >= ? AND rt.minlat <= ? AND rt.maxlon >= ? AND rt.minlon <= ? ORDER BY r.id`);
    const oneQ = db.prepare('SELECT * FROM osm_way WHERE id = ?');
    const geom = (r) => { const c = i32(r.coords); const g = []; for (let i = 0; i < c.length; i += 2) g.push({ lat: c[i] / 1e7, lon: c[i + 1] / 1e7 }); return g; };
    const wayEl = (r) => ({ type: 'way', id: r.id, nodes: [...f64(r.nodes)], geometry: geom(r), tags: JSON.parse(r.tags) });
    function query({ south, west, north, east }) {
      const ways = waysQ.all(south, north, west, east).map(wayEl);
      const rels = relsQ.all(south, north, west, east).map((r) => ({ type: 'relation', id: r.id, tags: JSON.parse(r.tags),
        members: JSON.parse(r.members).map((m) => {
          if (m.type !== 'way') return m; const w = oneQ.get(m.ref); return w ? { ...m, geometry: geom(w) } : m;
        }) }));
      return clipToBbox({ version: 0.6, generator: 'hike-tracker lokaal', osm3s: { timestamp_osm_base: meta.replicationTimestamp
        ? new Date(meta.replicationTimestamp * 1000).toISOString() : null }, elements: [...ways, ...rels] }, { south, west, north, east });
    }
    return { query, meta, poly, vlakken: heeftVlakken(db), vlakkenRond: (la, lo, m) => vlakkenRond(db, la, lo, m), db, close: () => db.close() };
  } catch (e) { db.close(); throw e; }
}

// ---------- import in een worker thread ----------
export function runImportWorker(args, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./osmImportWorker.js', import.meta.url), { workerData: args });
    let done = false;
    w.on('message', (m) => {
      if (m.type === 'progress') onProgress(m);
      else if (m.type === 'done') { done = true; resolve(m.meta); }
    });
    w.on('error', (e) => { done = true; reject(e); });
    w.on('exit', (code) => { if (!done) reject(new Error(`Verwerken gestopt (code ${code})`)); });
  });
}

// ---------- tekst voor beheer en startlog (Ronde 3 Taak 5, G6/L4): datum en tijd in Nederlandse tijd ----------
const TZ = 'Europe/Amsterdam';
export const datumNl = (ms) => new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ });
export const tijdNl = (ms) => new Date(ms).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });
/** { bijgewerktOp: datum Geofabrik-gegevens | null, verwerktOp: moment van ophalen } → één zin voor beheer en log */
export function kaartdataTekst({ bijgewerktOp, verwerktOp }) {
  const opgehaald = `Opgehaald op ${datumNl(verwerktOp)} om ${tijdNl(verwerktOp)}.`;
  return bijgewerktOp ? `Kaartgegevens van ${datumNl(bijgewerktOp)} (Geofabrik). ${opgehaald}` : opgehaald;
}
/** Na ronde 3: dezelfde gegevens als losse regels voor beheer (regio, gegevensdatum, ophaaldatum; zonder gegevensdatum twee regels) */
export function kaartdataRegels({ regioNaam, bijgewerktOp, verwerktOp }) {
  return [`Lokale kaartdata: ${regioNaam}.`,
    ...(bijgewerktOp ? [`Kaartgegevens van ${datumNl(bijgewerktOp)} (Geofabrik).`] : []),
    `Opgehaald op ${datumNl(verwerktOp)} om ${tijdNl(verwerktOp)}.`];
}

// ---------- service ----------
export const OSM_STEPS = ['downloaden', 'verwerken', 'omschakelen'];
const MB = (b) => Math.round(b / 1048576);

/**
 * region: { id, naam, pbfUrl, md5Url, polyUrl }. query(bbox) → JSON of null (geen lokale data of bbox niet helemaal gedekt).
 * Lokale resultaten gaan niet in osm_cache: een verse import wint dus altijd (DECISIONS, Taak 1c).
 */
export function createOsmLocal({ dataDir, region, fetchImpl = globalThis.fetch, runImport = runImportWorker, now = Date.now, log = console,
  idleMs = 60_000, minFreeBytes = 5 * 1024 ** 3, freeBytes = (d) => { const f = statfsSync(d); return f.bavail * f.bsize; } }) {
  const file = join(dataDir, 'osm.db');
  const tmp = file + '.nieuw';
  const dlDir = join(dataDir, 'osm-download');
  for (const f of [tmp, tmp + '.tw', tmp + '-journal']) rmSync(f, { force: true }); // restanten van een afgebroken import
  rmSync(dlDir, { recursive: true, force: true });
  let cur = null; // { ...openOsmDb, mtimeMs }
  let job = null;

  function current() {
    let st;
    try { st = statSync(file); } catch { if (cur) { cur.close(); cur = null; } return null; }
    if (cur && cur.mtimeMs === st.mtimeMs && cur.size === st.size) return cur;
    if (cur) { cur.close(); cur = null; }
    try { cur = { ...openOsmDb(file), mtimeMs: st.mtimeMs, size: st.size }; } catch (e) {
      log.error?.(`Lokale kaartdata (${file}) niet te openen: ${e.message}`); return null;
    }
    return cur;
  }

  function query(bbox) {
    const c = current();
    if (!c || !bboxInPoly(bbox, c.poly)) return null;
    return c.query(bbox);
  }

  function lokaalVan(meta) {
    const l = { regio: meta.region, regioNaam: meta.regionName,
      bijgewerktOp: meta.replicationTimestamp ? meta.replicationTimestamp * 1000 : null, verwerktOp: meta.importedAt };
    return { ...l, tekst: kaartdataTekst(l), regels: kaartdataRegels(l) };
  }

  function status() {
    const c = current();
    return {
      lokaal: c ? lokaalVan(c.meta) : null,
      job: job ? { ...job } : { state: null, stappen: OSM_STEPS },
    };
  }

  /** Verwerkt een PBF in de worker naar een tijdelijk bestand en schakelt in één stap om. */
  async function importFile(pbf, polyText, onProgress = () => {}) {
    rmSync(tmp, { force: true });
    try {
      const meta = await runImport({ pbf, polyText, region: region.id, regionName: region.naam, out: tmp }, onProgress);
      openOsmDb(tmp).close(); // controle: het nieuwe bestand is leesbaar
      if (cur) { cur.close(); cur = null; }
      renameSync(tmp, file);
      current();
      return meta;
    } finally { rmSync(tmp, { force: true }); }
  }

  const UA = { 'User-Agent': 'HikeTracker/1.0 (self-hosted scouting app)' };
  /** fetch met een idle-timer: zonder nieuwe data binnen idleMs → afbreken (een vastgelopen download blijft niet 'bezig'). */
  async function withIdle(url, use) {
    const ac = new AbortController();
    let timer;
    const kick = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(new Error(`${url}: geen data binnen ${Math.round(idleMs / 1000)} s`)), idleMs); };
    kick();
    try {
      const res = await fetchImpl(url, { headers: UA, signal: ac.signal });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return await use(res, kick, ac.signal);
    } catch (e) { throw ac.signal.aborted ? ac.signal.reason : e; } finally { clearTimeout(timer); }
  }
  const download = (url, dest, onBytes) => withIdle(url, async (res, kick, signal) => {
    const total = Number(res.headers.get('content-length')) || 0;
    const hash = createHash('md5'); let got = 0;
    const tap = new Transform({ transform(chunk, enc, cb) { kick(); hash.update(chunk); got += chunk.length; onBytes?.(got, total); cb(null, chunk); } });
    // pipeline: een schrijffout (ENOSPC, EIO) of afbreken wordt een rejectie, nooit een los 'error'-event
    // Race met het afbreeksignaal: een bron die nergens meer op reageert, laat pipeline anders eeuwig wachten.
    const aborted = new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    const done = pipeline(Readable.from(res.body), tap, createWriteStream(dest), { signal });
    done.catch(() => {}); // na een race-verlies geen onafgehandelde rejectie
    await Promise.race([done, aborted]);
    return hash.digest('hex');
  });
  const text = (url) => withIdle(url, (res) => res.text());

  /** Download + controle + verwerken + omschakelen, op de achtergrond. → job */
  function startUpdate() {
    if (job?.state === 'bezig') throw new HttpError(409, 'De kaartdata wordt al bijgewerkt');
    job = { state: 'bezig', stap: 'downloaden', stappen: OSM_STEPS, procent: 0, message: 'Kaartdata downloaden', gestartOp: now() };
    const update = (patch) => Object.assign(job, patch, { procent: Math.max(job.procent, patch.procent ?? job.procent) });
    (async () => {
      const pbf = join(dlDir, `${region.id}-latest.osm.pbf`);
      try {
        mkdirSync(dlDir, { recursive: true });
        const free = freeBytes(dataDir);
        if (free < minFreeBytes) {
          const gb = (n) => (n / 1024 ** 3).toFixed(1).replace('.', ',');
          throw Object.assign(new Error(`te weinig vrije schijfruimte (${gb(free)} GB)`), {
            melding: `Te weinig vrije schijfruimte om de kaartdata bij te werken: er is ${gb(free)} GB vrij, `
              + `nodig is ongeveer ${Math.round(minFreeBytes / 1024 ** 3)} GB. De oude kaartdata blijft gewoon werken.` });
        }
        const polyText = await text(region.polyUrl);
        parsePoly(polyText);
        const md5 = (await text(region.md5Url)).trim().split(/\s+/)[0].toLowerCase();
        if (!/^[0-9a-f]{32}$/.test(md5)) throw new Error('controlebestand (.md5) ongeldig');
        const got = await download(region.pbfUrl, pbf, (n, total) => update({
          procent: total ? Math.round((n / total) * 40) : 0,
          message: total ? `Kaartdata downloaden — ${MB(n)} van ${MB(total)} MB` : `Kaartdata downloaden — ${MB(n)} MB` }));
        if (got !== md5) throw new Error('download is beschadigd (controlegetal klopt niet)');
        const vorige = status().lokaal?.bijgewerktOp ?? null;
        update({ stap: 'verwerken', procent: 40, message: 'Kaartdata verwerken' });
        await importFile(pbf, polyText, (p) => update({ procent: 40 + Math.round((p.procent ?? 0) * 0.58), message: 'Kaartdata verwerken' }));
        const s = status().lokaal;
        const gegevens = s.bijgewerktOp ? ` (gegevens van ${datumNl(s.bijgewerktOp)})` : '';
        const al = s.bijgewerktOp && vorige === s.bijgewerktOp;
        update({ state: 'klaar', stap: 'omschakelen', procent: 100,
          message: al ? `Dit was al de nieuwste kaartdata${gegevens}.` : `Kaartdata bijgewerkt${gegevens}.` });
      } catch (e) {
        log.error?.('Kaartdata bijwerken mislukt:', e);
        update({ state: 'mislukt', message: e.melding ?? 'Kaartdata bijwerken is mislukt. De oude kaartdata blijft gewoon werken. Probeer het later opnieuw.',
          detail: e.message });
      } finally {
        try { rmSync(dlDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { log.warn?.('Downloadmap niet opgeruimd:', e.message); }
      }
    })().catch((e) => { // vangnet: nooit een onafgehandelde rejectie, en de job blijft niet op 'bezig' staan
      log.error?.('Kaartdata bijwerken: onverwachte fout', e);
      if (job.state === 'bezig') Object.assign(job, { state: 'mislukt', message: 'Kaartdata bijwerken is mislukt. De oude kaartdata blijft gewoon werken.', detail: e?.message });
    });
    return { ...job };
  }

  // Ronde 5 Taak 5: bron voor het risico van checkpoints (vlakken/vlakkenRond), of null zonder osm.db.
  const vlakBron = () => current();
  return { query, status, startUpdate, importFile, file, vlakBron, close: () => { if (cur) { cur.close(); cur = null; } } };
}

