#!/usr/bin/env node
// Ronde 2 Taak 1b — SPIKE (wegwerp-prototype, geen productiecode): lokaal wegennet uit een Geofabrik .osm.pbf.
// Eigen PBF-lezer met node:zlib (geen dependency). Alleen highway-wegen en privéterreinen (zelfde selectie als
// buildOverpassQuery) gaan naar tabellen in een (kopie van een) SQLite-database; opzoeken per bbox geeft Overpass-achtige JSON.
//
//   node scripts/spike-lokaal-wegennet.js import  <bestand.osm.pbf> <db>      verwerken + meten (tijd, piekgeheugen, schijf)
//   node scripts/spike-lokaal-wegennet.js query   <db> <route.gpx>            opzoeking route + 1500 m (tijd)
//   node scripts/spike-lokaal-wegennet.js compare <db> <route.gpx> <overpass.json|-> [uit.json]
//        vergelijkt lokaal met Overpass ('-' = nu vers ophalen via fetchOverpassAny en bewaren in uit.json)
//
// Gebruik ALLEEN op een kopie van de database; schrijft tabellen osm_way(+_rt) en osm_rel(+_rt).
import { openSync, readSync, closeSync, readFileSync, writeFileSync, statSync, rmSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { buildOverpassQuery, routeBbox, clipToBbox, buildGraph, fetchOverpassAny } from '../server/geo/osm.js';
import { findJunctions } from '../server/geo/junctions.js';
import { parseGpx } from '../server/geo/gpx.js';
import { haversineM } from '../server/geo/geo.js';

// ---------- protobuf-basis ----------
let buf, pos;
function varint() {
  let b = buf[pos++];
  if (b < 0x80) return b;
  let r = b & 0x7f, s = 128;
  do { b = buf[pos++]; r += (b & 0x7f) * s; s *= 128; } while (b >= 0x80);
  return r;
}
const TWO64 = 2 ** 64;
const int64 = (n) => (n >= 2 ** 63 ? n - TWO64 : n);
const zz = (n) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);
function skip(wt) {
  if (wt === 0) varint(); else if (wt === 1) pos += 8; else if (wt === 2) { const l = varint(); pos += l; } else if (wt === 5) pos += 4;
  else throw new Error('wiretype ' + wt);
}
function packed(a, b, fn) { const sp = pos; pos = a; const out = []; while (pos < b) out.push(fn()); pos = sp; return out; }

// ---------- bestandsniveau ----------
function* blobs(file) {
  const fd = openSync(file, 'r');
  const head = Buffer.alloc(4);
  let off = 0;
  try {
    while (readSync(fd, head, 0, 4, off) === 4) {
      const hl = head.readUInt32BE(0);
      const hb = Buffer.alloc(hl); readSync(fd, hb, 0, hl, off + 4);
      buf = hb; pos = 0; let type = '', size = 0;
      while (pos < hl) { const k = varint(); const f = k >>> 3, wt = k & 7;
        if (f === 1) { const l = varint(); type = hb.toString('utf8', pos, pos + l); pos += l; } else if (f === 3) size = varint(); else skip(wt); }
      yield { type, offset: off, headLen: hl, size, fd };
      off += 4 + hl + size;
    }
  } finally { closeSync(fd); }
}
function readBlob({ fd, offset, headLen, size }) {
  const b = Buffer.alloc(size); readSync(fd, b, 0, size, offset + 4 + headLen);
  buf = b; pos = 0; let raw = null, z = null;
  while (pos < size) { const k = varint(); const f = k >>> 3, wt = k & 7;
    if (f === 1 || f === 3) { const l = varint(); (f === 1 ? (raw = b.subarray(pos, pos + l)) : (z = b.subarray(pos, pos + l))); pos += l; } else skip(wt); }
  return raw ?? inflateSync(z);
}

// PrimitiveBlock: geeft {str(i), groups:[[a,b]], gran, latOff, lonOff}
function parseBlock(data) {
  buf = data; pos = 0;
  const strOff = []; const groups = []; let gran = 100, latOff = 0, lonOff = 0;
  while (pos < data.length) { const k = varint(); const f = k >>> 3, wt = k & 7;
    if (f === 1) { const l = varint(); const e = pos + l;
      while (pos < e) { const k2 = varint(); if ((k2 >>> 3) === 1) { const l2 = varint(); strOff.push(pos, pos + l2); pos += l2; } else skip(k2 & 7); } }
    else if (f === 2) { const l = varint(); groups.push([pos, pos + l]); pos += l; }
    else if (f === 17) gran = varint(); else if (f === 19) latOff = int64(varint()); else if (f === 20) lonOff = int64(varint());
    else skip(wt);
  }
  const cache = new Array(strOff.length / 2);
  const str = (i) => cache[i] ?? (cache[i] = data.toString('utf8', strOff[2 * i], strOff[2 * i + 1]));
  return { data, str, groups, gran, latOff, lonOff };
}
// elementen in een groep: cb(soort, a, b) met soort 1 node, 2 dense, 3 way, 4 relation
function eachInGroup(blk, cb) {
  for (const [a, b] of blk.groups) {
    buf = blk.data; pos = a;
    while (pos < b) { const k = varint(); const f = k >>> 3, wt = k & 7;
      if (wt === 2) { const l = varint(); const s = pos; pos += l; const sp = pos; cb(f, s, s + l); buf = blk.data; pos = sp; } else skip(wt); }
  }
}
function parseWay(blk, a, b) {
  buf = blk.data; pos = a; let id = 0, keys = null, vals = null, refs = null;
  while (pos < b) { const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && (f === 2 || f === 3 || f === 8)) { const l = varint(); const s = pos, e = pos + l; pos = e;
      if (f === 2) keys = packed(s, e, varint); else if (f === 3) vals = packed(s, e, varint);
      else { refs = []; let v = 0; const sp = pos; pos = s; while (pos < e) { v += zz(varint()); refs.push(v); } pos = sp; } }
    else if (f === 1) id = varint(); else skip(wt);
  }
  return { id, keys: keys ?? [], vals: vals ?? [], refs: refs ?? [] };
}
function parseRel(blk, a, b) {
  buf = blk.data; pos = a; let id = 0, keys = [], vals = [], roles = [], mem = [], types = [];
  while (pos < b) { const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && [2, 3, 8, 9, 10].includes(f)) { const l = varint(); const s = pos, e = pos + l; pos = e;
      if (f === 2) keys = packed(s, e, varint); else if (f === 3) vals = packed(s, e, varint); else if (f === 8) roles = packed(s, e, varint);
      else if (f === 10) types = packed(s, e, varint);
      else { let v = 0; const sp = pos; pos = s; while (pos < e) { v += zz(varint()); mem.push(v); } pos = sp; } }
    else if (f === 1) id = varint(); else skip(wt);
  }
  return { id, keys, vals, roles, mem, types };
}
const tagsOf = (blk, keys, vals) => { const t = {}; for (let i = 0; i < keys.length; i++) t[blk.str(keys[i])] = blk.str(vals[i]); return t; };
const PRIV_KEYS = ['landuse', 'leisure', 'amenity', 'barrier'];
const isPriv = (t) => (t.access === 'private' || t.access === 'no') && PRIV_KEYS.some((k) => t[k] !== undefined);
// zelfde selectie als buildOverpassQuery: way[highway] + way/relation[access~^(private|no)$][landuse|leisure|amenity|barrier]
const wayKind = (t) => (t.highway !== undefined ? 1 : isPriv(t) ? 2 : 0);

// ---------- groeiende lijst knoop-id's zonder losse JS-objecten ----------
class F64List {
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

let peakRss = 0;
const sampleMem = () => { const r = process.memoryUsage().rss; if (r > peakRss) peakRss = r; };
const MB = (b) => (b / 1048576).toFixed(0) + ' MB';

function schema(db) {
  db.exec(`DROP TABLE IF EXISTS osm_way; DROP TABLE IF EXISTS osm_way_rt; DROP TABLE IF EXISTS osm_rel; DROP TABLE IF EXISTS osm_rel_rt;
    CREATE TABLE osm_way (id INTEGER PRIMARY KEY, kind INTEGER NOT NULL, tags TEXT NOT NULL, nodes BLOB NOT NULL, coords BLOB NOT NULL);
    CREATE VIRTUAL TABLE osm_way_rt USING rtree(id, minlat, maxlat, minlon, maxlon);
    CREATE TABLE osm_rel (id INTEGER PRIMARY KEY, tags TEXT NOT NULL, members TEXT NOT NULL);
    CREATE VIRTUAL TABLE osm_rel_rt USING rtree(id, minlat, maxlat, minlon, maxlon);`);
}

function importPbf(file, dbPath) {
  const t0 = performance.now(); const lap = {}; let tl = t0;
  const mark = (n) => { const t = performance.now(); lap[n] = ((t - tl) / 1000).toFixed(1) + ' s'; tl = t; console.log(n, lap[n], 'rss', MB(process.memoryUsage().rss)); };
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=OFF;');
  const tmpPath = dbPath + '.spike-tmp';
  if (existsSync(tmpPath)) rmSync(tmpPath);
  db.exec(`ATTACH '${tmpPath.replaceAll("'", "''")}' AS t; PRAGMA t.journal_mode=OFF; PRAGMA t.synchronous=OFF;
    CREATE TABLE t.tw (id INTEGER PRIMARY KEY, kind INTEGER, tags TEXT, refs BLOB);`);
  schema(db);
  const insTw = db.prepare('INSERT OR IGNORE INTO t.tw VALUES (?,?,?,?)');
  const insRel = db.prepare('INSERT INTO osm_rel VALUES (?,?,?)');
  const need = new F64List();
  const nodeBlocks = [], wayBlocks = []; const memberWays = new Set();
  const stats = { blocks: 0, ways: 0, highway: 0, priv: 0, rels: 0, memberWays: 0 };
  const putWay = (w, kind, tags) => {
    insTw.run(w.id, kind, JSON.stringify(tags), new Uint8Array(new Float64Array(w.refs).buffer));
    for (const r of w.refs) need.push(r);
  };

  // Pass 1: alle blokken; relevante wegen en relaties, posities van node- en way-blokken
  db.exec('BEGIN');
  for (const bl of blobs(file)) {
    if (bl.type !== 'OSMData') continue;
    const blk = parseBlock(readBlob(bl)); stats.blocks++;
    let hasNodes = false, hasWays = false;
    eachInGroup(blk, (f, a, b) => {
      if (f === 1 || f === 2) { hasNodes = true; return; }
      if (f === 3) { hasWays = true; stats.ways++;
        const w = parseWay(blk, a, b);
        const tags = tagsOf(blk, w.keys, w.vals); const kind = wayKind(tags);
        if (kind) { kind === 1 ? stats.highway++ : stats.priv++; putWay(w, kind, tags); }
      } else if (f === 4) {
        const r = parseRel(blk, a, b); const tags = tagsOf(blk, r.keys, r.vals);
        if (!isPriv(tags)) return;
        stats.rels++;
        const members = r.mem.map((ref, i) => ({ type: ['node', 'way', 'relation'][r.types[i]], ref, role: blk.str(r.roles[i]) }));
        for (const m of members) if (m.type === 'way') memberWays.add(m.ref);
        insRel.run(r.id, JSON.stringify(tags), JSON.stringify(members));
      }
    });
    if (hasNodes) nodeBlocks.push(bl); if (hasWays) wayBlocks.push(bl);
    if (stats.blocks % 50 === 0) sampleMem();
  }
  db.exec('COMMIT'); mark('pass1 (alles)'); sampleMem();

  // Pass 2: alleen way-blokken, voor lidwegen van privé-relaties die zelf geen highway/privé zijn
  const has = db.prepare('SELECT 1 FROM t.tw WHERE id = ?');
  const missing = new Set([...memberWays].filter((id) => !has.get(id)));
  if (missing.size) {
    db.exec('BEGIN'); const fd2 = openSync(file, 'r');
    for (const bl of wayBlocks) {
      const blk = parseBlock(readBlob({ ...bl, fd: fd2 }));
      eachInGroup(blk, (f, a, b) => { if (f !== 3) return; const w = parseWay(blk, a, b);
        if (missing.has(w.id)) { stats.memberWays++; putWay(w, 0, tagsOf(blk, w.keys, w.vals)); } });
    }
    db.exec('COMMIT'); closeSync(fd2);
  }
  mark('pass2 (lidwegen)'); sampleMem();

  // Pass 3: alleen node-blokken; coördinaten van benodigde knopen (merge-join: bestand en lijst zijn op id gesorteerd)
  const ids = need.toSortedUnique(); sampleMem();
  const fd3 = openSync(file, 'r');
  const lat = new Int32Array(ids.length), lon = new Int32Array(ids.length); const found = new Uint8Array(ids.length);
  let p = 0, unsorted = 0, lastId = -Infinity;
  for (const bl of nodeBlocks) {
    const blk = parseBlock(readBlob({ ...bl, fd: fd3 }));
    const at = (id, la, lo) => {
      if (id < lastId) { unsorted++; p = 0; } lastId = id;
      while (p < ids.length && ids[p] < id) p++;
      if (p < ids.length && ids[p] === id) {
        lat[p] = Math.round((blk.latOff + blk.gran * la) / 100); lon[p] = Math.round((blk.lonOff + blk.gran * lo) / 100); found[p] = 1;
      }
    };
    eachInGroup(blk, (f, a, b) => {
      if (f !== 2) return; // Geofabrik gebruikt alleen DenseNodes
      buf = blk.data; pos = a; let ia, ib, la, lb, oa, ob;
      while (pos < b) { const k = varint(); const fn = k >>> 3, wt = k & 7;
        if (wt === 2 && (fn === 1 || fn === 8 || fn === 9)) { const l = varint(); const s = pos; pos += l;
          if (fn === 1) { ia = s; ib = s + l; } else if (fn === 8) { la = s; lb = s + l; } else { oa = s; ob = s + l; } }
        else skip(wt); }
      let id = 0, y = 0, x = 0, pi = ia, pl = la, po = oa;
      while (pi < ib) { pos = pi; id += zz(varint()); pi = pos; pos = pl; y += zz(varint()); pl = pos; pos = po; x += zz(varint()); po = pos; at(id, y, x); }
    });
  }
  closeSync(fd3); sampleMem();
  let nFound = 0; for (let i = 0; i < found.length; i++) nFound += found[i];
  mark('pass3 (knopen)');

  // Afronden: tw -> osm_way (+ rtree), relaties krijgen een bbox van hun lidwegen
  const insWay = db.prepare('INSERT INTO osm_way VALUES (?,?,?,?,?)');
  const insRt = db.prepare('INSERT INTO osm_way_rt VALUES (?,?,?,?,?)');
  let missingNodes = 0;
  db.exec('BEGIN');
  for (const row of db.prepare('SELECT id, kind, tags, refs FROM t.tw').iterate()) {
    const refs = new Float64Array(row.refs.buffer.slice(row.refs.byteOffset, row.refs.byteOffset + row.refs.byteLength));
    const keep = []; const c = [];
    let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
    for (const r of refs) { const i = bsearch(ids, r); if (i < 0 || !found[i]) { missingNodes++; continue; }
      keep.push(r); c.push(lat[i], lon[i]);
      if (lat[i] < a) a = lat[i]; if (lat[i] > b) b = lat[i]; if (lon[i] < cc) cc = lon[i]; if (lon[i] > d) d = lon[i]; }
    insWay.run(row.id, row.kind, row.tags, new Uint8Array(new Float64Array(keep).buffer), new Uint8Array(new Int32Array(c).buffer));
    if (row.kind && keep.length) insRt.run(row.id, a / 1e7, b / 1e7, cc / 1e7, d / 1e7);
  }
  const relRt = db.prepare('INSERT INTO osm_rel_rt VALUES (?,?,?,?,?)');
  const rtOf = db.prepare('SELECT coords FROM osm_way WHERE id = ?');
  for (const r of db.prepare('SELECT id, members FROM osm_rel').all()) {
    let a = Infinity, b = -Infinity, cc = Infinity, d = -Infinity;
    for (const m of JSON.parse(r.members)) { if (m.type !== 'way') continue; const w = rtOf.get(m.ref); if (!w) continue;
      const c = new Int32Array(w.coords.buffer.slice(w.coords.byteOffset, w.coords.byteOffset + w.coords.byteLength));
      for (let i = 0; i < c.length; i += 2) { a = Math.min(a, c[i]); b = Math.max(b, c[i]); cc = Math.min(cc, c[i + 1]); d = Math.max(d, c[i + 1]); } }
    if (a !== Infinity) relRt.run(r.id, a / 1e7, b / 1e7, cc / 1e7, d / 1e7);
  }
  db.exec('COMMIT'); sampleMem(); mark('afronden (tabel + rtree)');
  db.exec('DETACH t'); rmSync(tmpPath, { force: true });
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const size = db.prepare("SELECT name, SUM(pgsize) AS bytes FROM dbstat WHERE name LIKE 'osm_way%' OR name LIKE 'osm_rel%' OR name LIKE 'sqlite_autoindex_osm%' GROUP BY name").all();
  const total = size.reduce((s, r) => s + r.bytes, 0);
  db.close();
  const ru = process.resourceUsage();
  const res = { file, fileMB: +(statSync(file).size / 1048576).toFixed(1), totalS: +((performance.now() - t0) / 1000).toFixed(1), lap,
    peakRssSampled: MB(peakRss), maxRSS: MB(ru.maxRSS * 1024), stats, nodeIdsNeeded: ids.length, nodesFound: nFound, missingNodeRefs: missingNodes,
    unsortedNodes: unsorted, tableBytes: Object.fromEntries(size.map((r) => [r.name, MB(r.bytes)])), tableTotal: MB(total), dbFileMB: +(statSync(dbPath).size / 1048576).toFixed(1) };
  console.log(JSON.stringify(res, null, 2));
  return res;
}

// ---------- opzoeken: bbox -> Overpass-achtige JSON ----------
export function query(db, { south, west, north, east }) {
  const f64 = (b) => new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const i32 = (b) => new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const wayEl = (r) => { const n = f64(r.nodes), c = i32(r.coords); const geometry = [];
    for (let i = 0; i < c.length; i += 2) geometry.push({ lat: c[i] / 1e7, lon: c[i + 1] / 1e7 });
    return { type: 'way', id: r.id, nodes: [...n], geometry, tags: JSON.parse(r.tags) }; };
  const ways = db.prepare(`SELECT w.* FROM osm_way_rt rt JOIN osm_way w ON w.id = rt.id
    WHERE rt.maxlat >= ? AND rt.minlat <= ? AND rt.maxlon >= ? AND rt.minlon <= ? ORDER BY w.id`).all(south, north, west, east).map(wayEl);
  const one = db.prepare('SELECT * FROM osm_way WHERE id = ?');
  const rels = db.prepare(`SELECT r.* FROM osm_rel_rt rt JOIN osm_rel r ON r.id = rt.id
    WHERE rt.maxlat >= ? AND rt.minlat <= ? AND rt.maxlon >= ? AND rt.minlon <= ? ORDER BY r.id`).all(south, north, west, east)
    .map((r) => ({ type: 'relation', id: r.id, tags: JSON.parse(r.tags), members: JSON.parse(r.members).map((m) => {
      if (m.type !== 'way') return m; const w = one.get(m.ref); return w ? { ...m, geometry: wayEl(w).geometry } : m; }) }));
  return clipToBbox({ version: 0.6, generator: 'spike-lokaal-wegennet', elements: [...ways, ...rels] }, { south, west, north, east });
}

function graphCounts(json) {
  const g = buildGraph(json); let arms = 0; for (const a of g.adj.values()) arms += a.length;
  return { ways: g.ways.size, nodes: g.nodes.size, segments: arms / 2 };
}
const pct = (a, b) => (b ? (((a - b) / b) * 100).toFixed(2) + ' %' : 'n.v.t.');

async function compare(dbPath, gpx, ref, outPath) {
  const { points } = parseGpx(readFileSync(gpx, 'utf8'));
  const bbox = routeBbox(points, Number(process.env.BUF ?? 1500)); // BUF=100 voor de demo-fixture (die is met route + 100 m opgehaald)
  let over;
  if (ref === '-') {
    const t = performance.now();
    over = await fetchOverpassAny(buildOverpassQuery(bbox), undefined, { onAttempt: (a) => console.error('Overpass poging', a) });
    console.error('Overpass', ((performance.now() - t) / 1000).toFixed(1), 's');
    if (outPath) writeFileSync(outPath, JSON.stringify(over));
  } else over = JSON.parse(readFileSync(ref, 'utf8'));
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const local = query(db, bbox); db.close();
  over = clipToBbox(over, bbox);
  const ids = (j, t) => new Set(j.elements.filter((e) => e.type === t).map((e) => e.id));
  const diff = (t) => { const a = ids(local, t), b = ids(over, t);
    return { local: a.size, overpass: b.size, alleenLokaal: [...a].filter((x) => !b.has(x)), alleenOverpass: [...b].filter((x) => !a.has(x)) }; };
  // inhoudelijke verschillen bij gemeenschappelijke wegen
  const om = new Map(over.elements.filter((e) => e.type === 'way').map((e) => [e.id, e]));
  const changed = [];
  for (const e of local.elements) { if (e.type !== 'way' || !om.has(e.id)) continue; const o = om.get(e.id);
    const why = [];
    if (JSON.stringify(e.nodes) !== JSON.stringify(o.nodes)) why.push('nodes');
    if (JSON.stringify(Object.entries(e.tags).sort()) !== JSON.stringify(Object.entries(o.tags ?? {}).sort())) why.push('tags');
    if (e.geometry.some((g, i) => !o.geometry[i] || haversineM(g, o.geometry[i]) > 0.05)) why.push('geometrie');
    if (why.length) changed.push({ id: e.id, why }); }
  const near = routeBbox(points, 100);
  const run = (j) => findJunctions(points, clipToBbox(j, near), {});
  const jl = run(local), jo = run(over);
  const used = new Set(); let maxD = 0; const unmatched = [];
  for (const a of jl) { let best = -1, bd = Infinity;
    jo.forEach((b, i) => { if (used.has(i)) return; const d = haversineM(a, b); if (d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd <= 2) { used.add(best); maxD = Math.max(maxD, bd); } else unmatched.push({ lat: a.lat, lon: a.lon, dichtstbijM: +bd.toFixed(1) }); }
  const gl = graphCounts(local), go = graphCounts(over);
  const res = { route: gpx, overpassTimestamp: over.osm3s?.timestamp_osm_base ?? null, ways: diff('way'), relations: diff('relation'),
    gewijzigdeWegen: changed, graaf: { lokaal: gl, overpass: go, knopenVerschil: pct(gl.nodes, go.nodes), segmentenVerschil: pct(gl.segments, go.segments) },
    kruispunten: { lokaal: jl.length, overpass: jo.length, gekoppeldBinnen2m: used.size, maxAfstandM: +maxD.toFixed(3), nietGekoppeldLokaal: unmatched,
      nietGekoppeldOverpass: jo.filter((_, i) => !used.has(i)).map((b) => ({ lat: b.lat, lon: b.lon })) } };
  console.log(JSON.stringify(res, null, 2));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'import') importPbf(args[0], args[1]);
else if (cmd === 'query') {
  const { points } = parseGpx(readFileSync(args[1], 'utf8'));
  const bbox = routeBbox(points, 1500);
  const t0 = performance.now(); const db = new DatabaseSync(args[0], { readOnly: true });
  const j = query(db, bbox); const t1 = performance.now(); db.close();
  const s = JSON.stringify(j).length;
  // nogmaals (warme cache)
  const t2 = performance.now(); const db2 = new DatabaseSync(args[0], { readOnly: true }); query(db2, bbox); db2.close(); const t3 = performance.now();
  console.log(JSON.stringify({ bbox, elements: j.elements.length, jsonKB: Math.round(s / 1024), koudMs: Math.round(t1 - t0), warmMs: Math.round(t3 - t2) }));
} else if (cmd === 'compare') await compare(args[0], args[1], args[2], args[3]);
else console.log('gebruik: import <pbf> <db> | query <db> <gpx> | compare <db> <gpx> <overpass.json|-> [uit.json]');
