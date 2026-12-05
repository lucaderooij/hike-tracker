// Ronde 2 Taak 1c: schrijft een klein .osm.pbf-bestand voor tests (geen echte data in git).
// Alleen wat de lezer nodig heeft: HeaderBlock, DenseNodes of gewone Nodes, Ways, Relations; zlib-blobs.
import { deflateSync } from 'node:zlib';

const varint = (n) => { const out = []; while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); return out; };
const zz = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const key = (f, wt) => varint(f * 8 + wt);
const fVar = (f, n) => [...key(f, 0), ...varint(n)];
const fBytes = (f, bytes) => [...key(f, 2), ...varint(bytes.length), ...bytes];
const fStr = (f, s) => fBytes(f, [...Buffer.from(s, 'utf8')]);
const packed = (f, arr) => fBytes(f, arr.flatMap(varint));
const packedDelta = (f, arr) => { let prev = 0; return fBytes(f, arr.flatMap((v) => { const d = v - prev; prev = v; return varint(zz(d)); })); };

function blob(type, payload, { raw = false } = {}) {
  const data = Buffer.from(payload);
  const body = Buffer.from(raw ? fBytes(1, [...data]) : [...fVar(2, data.length), ...fBytes(3, [...deflateSync(data)])]);
  const head = Buffer.from([...fStr(1, type), ...fVar(3, body.length)]);
  const len = Buffer.alloc(4); len.writeUInt32BE(head.length);
  return Buffer.concat([len, head, body]);
}

function block(groups, strings) {
  const st = fBytes(1, strings.flatMap((s) => fStr(1, s)));
  return [...st, ...groups.flatMap((g) => fBytes(2, g)), ...fVar(17, 100)];
}

/**
 * nodes [{id, lat, lon, tags}], ways [{id, refs, tags}], relations [{id, tags, members:[{type,ref,role}]}]
 * opties: sorted (Sort.Type_then_ID in de header), timestamp (s), required (extra required_features),
 * plainNodes (gewone Node i.p.v. DenseNodes), nodeBlocks (aantal blokken voor knopen), rawBlobs.
 */
export function writePbf({ nodes = [], ways = [], relations = [], sorted = true, timestamp = 1764892800, required = [],
  plainNodes = false, nodeBlocks = 1, rawBlobs = false } = {}) {
  const header = [...fStr(4, 'OsmSchema-V0.6'), ...fStr(4, 'DenseNodes'), ...required.flatMap((r) => fStr(4, r)),
    ...(sorted ? fStr(5, 'Sort.Type_then_ID') : []), ...fStr(16, 'miniPbf-test'),
    ...(timestamp != null ? fVar(32, timestamp) : [])];
  const parts = [blob('OSMHeader', header, { raw: rawBlobs })];

  const strings = [''];
  const sid = (s) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const per = Math.ceil(nodes.length / nodeBlocks) || 1;
  for (let b = 0; b < nodes.length; b += per) {
    const ns = nodes.slice(b, b + per);
    strings.length = 1;
    let group;
    if (plainNodes) {
      group = ns.flatMap((n) => {
        const t = Object.entries(n.tags ?? {});
        return fBytes(1, [...fVar(1, zz(n.id)), ...packed(2, t.map(([k]) => sid(k))), ...packed(3, t.map(([, v]) => sid(v))),
          ...fVar(8, zz(Math.round(n.lat * 1e7))), ...fVar(9, zz(Math.round(n.lon * 1e7)))]);
      });
    } else {
      const kv = ns.flatMap((n) => [...Object.entries(n.tags ?? {}).flatMap(([k, v]) => [sid(k), sid(v)]), 0]);
      group = fBytes(2, [...packedDelta(1, ns.map((n) => n.id)), ...packedDelta(8, ns.map((n) => Math.round(n.lat * 1e7))),
        ...packedDelta(9, ns.map((n) => Math.round(n.lon * 1e7))), ...packed(10, kv)]);
    }
    parts.push(blob('OSMData', block([group], [...strings]), { raw: rawBlobs }));
  }
  if (ways.length) {
    strings.length = 1;
    const group = ways.flatMap((w) => {
      const t = Object.entries(w.tags ?? {});
      return fBytes(3, [...fVar(1, w.id), ...packed(2, t.map(([k]) => sid(k))), ...packed(3, t.map(([, v]) => sid(v))), ...packedDelta(8, w.refs)]);
    });
    parts.push(blob('OSMData', block([group], [...strings]), { raw: rawBlobs }));
  }
  if (relations.length) {
    strings.length = 1;
    const TYPES = { node: 0, way: 1, relation: 2 };
    const group = relations.flatMap((r) => {
      const t = Object.entries(r.tags ?? {});
      return fBytes(4, [...fVar(1, r.id), ...packed(2, t.map(([k]) => sid(k))), ...packed(3, t.map(([, v]) => sid(v))),
        ...packed(8, r.members.map((m) => sid(m.role))), ...packedDelta(9, r.members.map((m) => m.ref)),
        ...packed(10, r.members.map((m) => TYPES[m.type]))]);
    });
    parts.push(blob('OSMData', block([group], [...strings]), { raw: rawBlobs }));
  }
  return Buffer.concat(parts);
}

/** Geofabrik .poly-tekst voor ringen [[lon,lat],...]; een ring met hole: true krijgt een '!'-sectie. */
export function writePoly(name, rings) {
  const lines = [name];
  rings.forEach((r, i) => {
    lines.push(`${r.hole ? '!' : ''}${i + 1}`);
    for (const [lon, lat] of r.pts) lines.push(`   ${lon.toExponential(6)}   ${lat.toExponential(6)}`);
    lines.push('END');
  });
  lines.push('END');
  return lines.join('\n') + '\n';
}
