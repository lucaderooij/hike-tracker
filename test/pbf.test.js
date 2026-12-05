// Ronde 2 Taak 1c: PBF-lezer op een in de test gemaakt mini-bestand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readHeader, blobs, readBlob, parseBlock, eachInGroup, parseWay, parseRel, tagsOf, eachNode } from '../server/geo/pbf.js';
import { writePbf } from './helpers/miniPbf.js';

const dir = mkdtempSync(join(tmpdir(), 'pbf-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const put = (name, buf) => { const p = join(dir, name); writeFileSync(p, buf); return p; };

const NODES = [
  { id: 1, lat: 52.27, lon: 4.97 }, { id: 2, lat: 52.2701234, lon: 4.9712345, tags: { amenity: 'bench' } },
  { id: 5_000_000_000, lat: -33.5, lon: -70.25 }, // id > 2^32 en negatieve coördinaten
];
const WAYS = [{ id: 10, refs: [1, 2, 5_000_000_000], tags: { highway: 'residential', name: 'Één straat' } }];
const RELS = [{ id: 100, tags: { type: 'multipolygon', access: 'private', landuse: 'farmyard' },
  members: [{ type: 'way', ref: 10, role: 'outer' }, { type: 'node', ref: 2, role: '' }] }];

function readAll(file) {
  const nodes = [], ways = [], rels = [];
  for (const bl of blobs(file)) {
    if (bl.type !== 'OSMData') continue;
    const blk = parseBlock(readBlob(bl));
    eachInGroup(blk, (f, a, b) => {
      if (f === 1 || f === 2) eachNode(blk, f, a, b, (id, la, lo) => nodes.push({ id, lat: la / 1e7, lon: lo / 1e7 }));
      else if (f === 3) { const w = parseWay(blk, a, b); ways.push({ id: w.id, refs: w.refs, tags: tagsOf(blk, w.keys, w.vals) }); }
      else if (f === 4) { const r = parseRel(blk, a, b); rels.push({ id: r.id, tags: tagsOf(blk, r.keys, r.vals), mem: r.mem, types: r.types, roles: r.roles.map(blk.str) }); }
    });
  }
  return { nodes, ways, rels };
}

test('header: kenmerken, sortering en replicatietijdstempel', () => {
  const h = readHeader(put('a.pbf', writePbf({ nodes: NODES, timestamp: 1764892800 })));
  assert.deepEqual(h.requiredFeatures, ['OsmSchema-V0.6', 'DenseNodes']);
  assert.ok(h.optionalFeatures.includes('Sort.Type_then_ID'));
  assert.equal(h.replicationTimestamp, 1764892800);
  assert.equal(readHeader(put('b.pbf', writePbf({ nodes: NODES, timestamp: null }))).replicationTimestamp, null);
});

test('header: onbekend verplicht kenmerk (bv. historie) → luide fout', () => {
  assert.throws(() => readHeader(put('h.pbf', writePbf({ nodes: NODES, required: ['HistoricalInformation'] }))), /niet-ondersteunde kenmerken: HistoricalInformation/);
});

for (const [naam, opts] of [['DenseNodes', {}], ['gewone Nodes', { plainNodes: true }], ['raw blobs, knopen over 2 blokken', { rawBlobs: true, nodeBlocks: 2 }]]) {
  test(`knopen, wegen en relaties lezen (${naam})`, () => {
    const r = readAll(put(`n-${naam.length}.pbf`, writePbf({ nodes: NODES, ways: WAYS, relations: RELS, ...opts })));
    assert.deepEqual(r.nodes.map((n) => n.id), [1, 2, 5_000_000_000]);
    assert.equal(r.nodes[1].lat, 52.2701234); assert.equal(r.nodes[1].lon, 4.9712345);
    assert.equal(r.nodes[2].lat, -33.5); assert.equal(r.nodes[2].lon, -70.25);
    assert.deepEqual(r.ways, [{ id: 10, refs: [1, 2, 5_000_000_000], tags: { highway: 'residential', name: 'Één straat' } }]);
    assert.equal(r.rels.length, 1);
    assert.deepEqual(r.rels[0].mem, [10, 2]); assert.deepEqual(r.rels[0].types, [1, 0]); assert.deepEqual(r.rels[0].roles, ['outer', '']);
    assert.equal(r.rels[0].tags.access, 'private');
  });
}

test('afgekapt bestand → luide fout', () => {
  const full = writePbf({ nodes: NODES, ways: WAYS });
  assert.throws(() => [...blobs(put('kort.pbf', full.subarray(0, full.length - 5)))], /afgekapt/);
});
