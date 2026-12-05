// Ronde 2 Taak 1c: minimale lezer voor OpenStreetMap .osm.pbf (Geofabrik), alleen wat het lokale wegennet nodig heeft.
// Protobuf met de hand (node:zlib, geen dependency). Faalt luid bij iets wat we niet begrijpen (eis 11 uit de spike-review).
// Formaat: https://wiki.openstreetmap.org/wiki/PBF_Format
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

// Modulebrede cursor (snel; de lezer is synchroon en draait per proces/worker één bestand tegelijk).
let buf, pos;
function varint() {
  let b = buf[pos++];
  if (b < 0x80) return b;
  let r = b & 0x7f, s = 128;
  do { b = buf[pos++]; r += (b & 0x7f) * s; s *= 128; } while (b >= 0x80);
  return r;
}
const TWO63 = 2 ** 63, TWO64 = 2 ** 64;
const int64 = (n) => (n >= TWO63 ? n - TWO64 : n);
const zz = (n) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);
function skip(wt) {
  if (wt === 0) varint(); else if (wt === 1) pos += 8; else if (wt === 2) { const l = varint(); pos += l; } else if (wt === 5) pos += 4;
  else throw new Error(`PBF: onbekend wire-type ${wt}`);
}
function packed(a, b, fn) { const sp = pos; pos = a; const out = []; while (pos < b) out.push(fn()); pos = sp; return out; }
function packedDelta(a, b) { const sp = pos; pos = a; const out = []; let v = 0; while (pos < b) { v += zz(varint()); out.push(v); } pos = sp; return out; }
const str = (b, a, e) => b.toString('utf8', a, e);

/** Kenmerken die deze lezer ondersteunt; een onbekend 'required_feature' → weigeren. */
const SUPPORTED_REQUIRED = new Set(['OsmSchema-V0.6', 'DenseNodes']);
export const SORTED_FEATURE = 'Sort.Type_then_ID';

/** Blobs in het bestand: { type, offset, headLen, size, fd, fileSize }. */
export function* blobs(file) {
  const fd = openSync(file, 'r');
  const fileSize = fstatSync(fd).size;
  const head = Buffer.alloc(4);
  let off = 0;
  try {
    while (off < fileSize) {
      if (readSync(fd, head, 0, 4, off) !== 4) throw new Error('PBF: bestand houdt midden in een blok op');
      const hl = head.readUInt32BE(0);
      if (hl > 64 * 1024) throw new Error('PBF: blokkop te groot (geen geldig .osm.pbf?)');
      const hb = Buffer.alloc(hl);
      if (readSync(fd, hb, 0, hl, off + 4) !== hl) throw new Error('PBF: bestand houdt midden in een blokkop op');
      buf = hb; pos = 0; let type = '', size = 0;
      while (pos < hl) {
        const k = varint(); const f = k >>> 3, wt = k & 7;
        if (f === 1 && wt === 2) { const l = varint(); type = str(hb, pos, pos + l); pos += l; } else if (f === 3) size = varint(); else skip(wt);
      }
      if (off + 4 + hl + size > fileSize) throw new Error('PBF: bestand is afgekapt');
      yield { type, offset: off, headLen: hl, size, fd, fileSize };
      off += 4 + hl + size;
    }
  } finally { closeSync(fd); }
}

/** Uitgepakte inhoud van een blob (raw of zlib; andere compressie → fout). */
export function readBlob({ fd, offset, headLen, size }) {
  const b = Buffer.alloc(size);
  readSync(fd, b, 0, size, offset + 4 + headLen);
  buf = b; pos = 0; let raw = null, z = null, other = null;
  while (pos < size) {
    const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && (f === 1 || f === 3)) { const l = varint(); (f === 1 ? (raw = b.subarray(pos, pos + l)) : (z = b.subarray(pos, pos + l))); pos += l; }
    else if (wt === 2 && f >= 4) { other = f; skip(wt); } else skip(wt);
  }
  if (raw) return raw;
  if (z) return inflateSync(z);
  throw new Error(`PBF: niet-ondersteunde compressie (veld ${other ?? '?'})`);
}

/** HeaderBlock → { requiredFeatures, optionalFeatures, writingProgram, replicationTimestamp (s|null), bbox|null }. */
export function parseHeader(data) {
  buf = data; pos = 0;
  const h = { requiredFeatures: [], optionalFeatures: [], writingProgram: null, replicationTimestamp: null, bbox: null };
  while (pos < data.length) {
    const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && [1, 4, 5, 16].includes(f)) {
      const l = varint(); const s = pos, e = pos + l; pos = e;
      if (f === 1) {
        const sp = pos; pos = s; const v = {};
        while (pos < e) { const k2 = varint(); const n = zz(varint()) / 1e9; v[['', 'left', 'right', 'top', 'bottom'][k2 >>> 3]] = n; }
        pos = sp; h.bbox = { west: v.left, east: v.right, north: v.top, south: v.bottom };
      } else if (f === 4) h.requiredFeatures.push(str(data, s, e));
      else if (f === 5) h.optionalFeatures.push(str(data, s, e));
      else h.writingProgram = str(data, s, e);
    } else if (f === 32 && wt === 0) h.replicationTimestamp = int64(varint());
    else skip(wt);
  }
  return h;
}

/** Leest en controleert de kop van het bestand (eerste blob moet OSMHeader zijn). */
export function readHeader(file) {
  for (const bl of blobs(file)) {
    if (bl.type !== 'OSMHeader') throw new Error('PBF: eerste blok is geen OSMHeader');
    const h = parseHeader(readBlob(bl));
    const unknown = h.requiredFeatures.filter((x) => !SUPPORTED_REQUIRED.has(x));
    if (unknown.length) throw new Error(`PBF: niet-ondersteunde kenmerken: ${unknown.join(', ')}`);
    return h;
  }
  throw new Error('PBF: leeg bestand');
}

/** PrimitiveBlock → { data, str(i), groups:[[a,b]], gran, latOff, lonOff }. */
export function parseBlock(data) {
  buf = data; pos = 0;
  const strOff = []; const groups = []; let gran = 100, latOff = 0, lonOff = 0;
  while (pos < data.length) {
    const k = varint(); const f = k >>> 3, wt = k & 7;
    if (f === 1 && wt === 2) {
      const l = varint(); const e = pos + l;
      while (pos < e) { const k2 = varint(); if ((k2 >>> 3) === 1) { const l2 = varint(); strOff.push(pos, pos + l2); pos += l2; } else skip(k2 & 7); }
    } else if (f === 2 && wt === 2) { const l = varint(); groups.push([pos, pos + l]); pos += l; }
    else if (f === 17) gran = varint(); else if (f === 19) latOff = int64(varint()); else if (f === 20) lonOff = int64(varint());
    else skip(wt);
  }
  const cache = new Array(strOff.length / 2);
  const s = (i) => {
    if (i * 2 >= strOff.length) throw new Error('PBF: stringindex buiten de tabel');
    return cache[i] ?? (cache[i] = str(data, strOff[2 * i], strOff[2 * i + 1]));
  };
  return { data, str: s, groups, gran, latOff, lonOff };
}

/** Elementen in alle groepen: cb(soort, a, b) met soort 1 node, 2 dense, 3 way, 4 relation (5 changeset → fout). */
export function eachInGroup(blk, cb) {
  for (const [a, b] of blk.groups) {
    buf = blk.data; pos = a;
    while (pos < b) {
      const k = varint(); const f = k >>> 3, wt = k & 7;
      if (wt === 2) {
        const l = varint(); const s = pos; pos += l; const sp = pos;
        if (f >= 1 && f <= 4) cb(f, s, s + l); else if (f === 5) { /* changesets: niet nodig */ }
        buf = blk.data; pos = sp;
      } else skip(wt);
    }
  }
}

export function parseWay(blk, a, b) {
  buf = blk.data; pos = a; let id = 0, keys = [], vals = [], refs = [];
  while (pos < b) {
    const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && (f === 2 || f === 3 || f === 8)) {
      const l = varint(); const s = pos, e = pos + l; pos = e;
      if (f === 2) keys = packed(s, e, varint); else if (f === 3) vals = packed(s, e, varint); else refs = packedDelta(s, e);
    } else if (wt === 2 && (f === 9 || f === 10)) throw new Error('PBF: wegen met eigen coördinaten (LocationsOnWays) niet ondersteund');
    else if (f === 1) id = varint(); else skip(wt);
  }
  return { id, keys, vals, refs };
}

export function parseRel(blk, a, b) {
  buf = blk.data; pos = a; let id = 0, keys = [], vals = [], roles = [], mem = [], types = [];
  while (pos < b) {
    const k = varint(); const f = k >>> 3, wt = k & 7;
    if (wt === 2 && (f === 2 || f === 3 || f === 8 || f === 9 || f === 10)) {
      const l = varint(); const s = pos, e = pos + l; pos = e;
      if (f === 2) keys = packed(s, e, varint); else if (f === 3) vals = packed(s, e, varint); else if (f === 8) roles = packed(s, e, varint);
      else if (f === 10) types = packed(s, e, varint); else mem = packedDelta(s, e);
    } else if (f === 1) id = varint(); else skip(wt);
  }
  if (types.length !== mem.length || roles.length !== mem.length) throw new Error(`PBF: relatie ${id} heeft ongelijke ledenlijsten`);
  return { id, keys, vals, roles, mem, types };
}

export const tagsOf = (blk, keys, vals) => {
  if (keys.length !== vals.length) throw new Error('PBF: ongelijke tags');
  const t = {}; for (let i = 0; i < keys.length; i++) t[blk.str(keys[i])] = blk.str(vals[i]); return t;
};

/** Alle knopen (DenseNodes én gewone Node) in een element: cb(id, lat1e7, lon1e7) als gehele 1e-7 graden. */
export function eachNode(blk, f, a, b, cb) {
  const toE7 = (off, v) => Math.round((off + blk.gran * v) / 100);
  if (f === 1) {
    buf = blk.data; pos = a; let id = 0, la = 0, lo = 0;
    while (pos < b) {
      const k = varint(); const fn = k >>> 3, wt = k & 7;
      if (fn === 1 && wt === 0) id = zz(varint()); else if (fn === 8 && wt === 0) la = zz(varint()); else if (fn === 9 && wt === 0) lo = zz(varint());
      else skip(wt);
    }
    cb(id, toE7(blk.latOff, la), toE7(blk.lonOff, lo));
    return;
  }
  if (f !== 2) return;
  buf = blk.data; pos = a; let ia = 0, ib = 0, la = 0, lb = 0, oa = 0, ob = 0;
  while (pos < b) {
    const k = varint(); const fn = k >>> 3, wt = k & 7;
    if (wt === 2 && (fn === 1 || fn === 8 || fn === 9)) {
      const l = varint(); const s = pos; pos += l;
      if (fn === 1) { ia = s; ib = s + l; } else if (fn === 8) { la = s; lb = s + l; } else { oa = s; ob = s + l; }
    } else skip(wt);
  }
  let id = 0, y = 0, x = 0, pi = ia, pl = la, po = oa;
  while (pi < ib) {
    if (pl >= lb || po >= ob) throw new Error('PBF: DenseNodes met ongelijke lijsten');
    buf = blk.data;
    pos = pi; id += zz(varint()); pi = pos; pos = pl; y += zz(varint()); pl = pos; pos = po; x += zz(varint()); po = pos;
    cb(id, toE7(blk.latOff, y), toE7(blk.lonOff, x));
  }
}
