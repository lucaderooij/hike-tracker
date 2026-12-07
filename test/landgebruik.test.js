// Ronde 5 Taak 4 (I8, P7): landgebruik (bos, heide, water, bebouwing, hoogbouw) als tabel `vlak` in osm.db.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { soortVan, vlakkenRond, heeftVlakken, vereenvoudigVlak } from '../server/geo/landgebruik.js';
import { importPbf, openOsmDb } from '../server/services/osmLocal.js';
import { writePbf, writePoly } from './helpers/miniPbf.js';

const dir = mkdtempSync(join(tmpdir(), 'landgebruik-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('soortVan: 12 tag-combinaties gelijk aan de kopie in maak-fixtures.js van commit a7b088e', () => {
  const geval = [
    [{ building: 'yes' }, null],
    [{ building: 'yes', 'building:levels': '2' }, 'bebouwing'],
    [{ building: 'apartments', 'building:levels': '8' }, 'hoogbouw'],
    [{ building: 'yes', height: '25' }, 'hoogbouw'],
    [{ building: 'no', landuse: 'forest' }, 'bos'],
    [{ natural: 'wood' }, 'bos'],
    [{ natural: 'scrub' }, 'heide'],
    [{ landuse: 'heath' }, 'heide'],
    [{ landuse: 'meadow' }, 'weiland'],
    [{ waterway: 'riverbank' }, 'water'],
    [{ amenity: 'parking' }, 'bebouwing'],
    [{ highway: 'footway' }, null],
  ];
  for (const [tags, verwacht] of geval) assert.equal(soortVan(tags), verwacht, JSON.stringify(tags));
});

// ---- mini-gebied: een bos (way), een bos als multipolygon uit twee halve lidwegen, weiland, gebouw zonder hoogte ----
const N = (id, lat, lon) => ({ id, lat, lon });
const NODES = [
  N(1, 52.2700, 4.9700), N(2, 52.2700, 4.9710), N(3, 52.2710, 4.9710), N(4, 52.2710, 4.9700), // bos 10
  N(5, 52.2800, 4.9800), N(6, 52.2800, 4.9810), N(7, 52.2810, 4.9810), N(8, 52.2810, 4.9800), // rel 100 (water)
  N(11, 52.2900, 4.9900), N(12, 52.2900, 4.9910), N(13, 52.2910, 4.9910), // weiland 13
  N(21, 52.2600, 4.9600), N(22, 52.2600, 4.9601), N(23, 52.2601, 4.9601), // gebouw 14 (geen hoogte) en 15 (hoogbouw)
  N(31, 52.2650, 4.9650), N(32, 52.2650, 4.9660), // weg
];
const WAYS = [
  { id: 10, refs: [1, 2, 3, 4, 1], tags: { landuse: 'forest' } },
  { id: 11, refs: [5, 6, 7], tags: {} }, { id: 12, refs: [7, 8, 5], tags: {} }, // lidwegen
  { id: 13, refs: [11, 12, 13, 11], tags: { landuse: 'meadow' } },
  { id: 14, refs: [21, 22, 23, 21], tags: { building: 'yes' } },
  { id: 15, refs: [21, 22, 23, 21], tags: { building: 'yes', 'building:levels': '10' } },
  { id: 16, refs: [31, 32], tags: { highway: 'path' } },
];
const RELS = [{ id: 100, tags: { type: 'multipolygon', natural: 'water' },
  members: [{ type: 'way', ref: 11, role: 'outer' }, { type: 'way', ref: 12, role: 'outer' }] }];
const SQUARE = writePoly('test', [{ pts: [[4.9, 52.2], [5.1, 52.2], [5.1, 52.4], [4.9, 52.4], [4.9, 52.2]] }]);

let seq = 0;
function importMini() {
  seq++;
  const pbf = join(dir, `mini${seq}.pbf`); writeFileSync(pbf, writePbf({ nodes: NODES, ways: WAYS, relations: RELS }));
  const out = join(dir, `mini${seq}.db`);
  importPbf(pbf, { polyText: SQUARE, region: 'test', out, now: () => 1 });
  return out;
}

test('import schrijft vlak-rijen (ways en multipolygonen) met soort, bbox en ring op 6 decimalen; geen weiland', () => {
  const out = importMini();
  const db = new DatabaseSync(out, { readOnly: true });
  const rijen = db.prepare('SELECT soort, minlat, minlon, maxlat, maxlon, ring FROM vlak ORDER BY soort').all();
  assert.deepEqual(rijen.map((r) => r.soort), ['bos', 'hoogbouw', 'water']);
  const bos = rijen[0];
  assert.deepEqual([bos.minlat, bos.minlon, bos.maxlat, bos.maxlon], [52.27, 4.97, 52.271, 4.971]);
  assert.deepEqual(JSON.parse(bos.ring), [[52.27, 4.97], [52.27, 4.971], [52.271, 4.971], [52.271, 4.97], [52.27, 4.97]]);
  const water = rijen[2];
  assert.deepEqual([water.minlat, water.minlon, water.maxlat, water.maxlon], [52.28, 4.98, 52.281, 4.981]);
  assert.equal(JSON.parse(water.ring).length, 5); // twee lidwegen samengevoegd tot één gesloten ring
  const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'vlak'").all().map((r) => r.sql).join();
  assert.match(idx, /\(\s*minlat\s*,\s*minlon\s*\)/);
  // het wegennet blijft hetzelfde: gebouwen en bos komen niet in osm_way
  assert.deepEqual(db.prepare('SELECT id FROM osm_way ORDER BY id').all().map((r) => r.id), [16]);
  db.close();
});

test('vlakkenRond vindt het bos binnen 25 m, niet op 200 m; openOsmDb meldt vlak', () => {
  const out = importMini();
  const db = new DatabaseSync(out, { readOnly: true });
  assert.equal(heeftVlakken(db), true);
  const oost = 4.971 + 20 / (111_320 * Math.cos((52.2705 * Math.PI) / 180)); // 20 m ten oosten van de bosrand
  assert.deepEqual(vlakkenRond(db, 52.2705, oost, 25).map((v) => v.soort), ['bos']);
  const ver = 4.971 + 200 / (111_320 * Math.cos((52.2705 * Math.PI) / 180));
  assert.deepEqual(vlakkenRond(db, 52.2705, ver, 25), []);
  assert.equal(vlakkenRond(db, 52.2705, 4.9705, 25)[0].ring.length, 5);
  db.close();
  const o = openOsmDb(out); assert.equal(o.vlakken, true); o.close();
});

test('osm.db zonder vlak: heeftVlakken false, vlakkenRond leeg', () => {
  const out = importMini();
  const db = new DatabaseSync(out); db.exec('DROP TABLE vlak'); db.close();
  const ro = new DatabaseSync(out, { readOnly: true });
  assert.equal(heeftVlakken(ro), false);
  assert.deepEqual(vlakkenRond(ro, 52.2705, 4.9705, 25), []);
  ro.close();
  const o = openOsmDb(out); assert.equal(o.vlakken, false); o.close();
});

test('vereenvoudigVlak: < 200 m² valt weg behalve hoogbouw; punten binnen 2 m van de lijn vallen weg', () => {
  const klein = [[52.27, 4.97], [52.27, 4.9701], [52.2701, 4.9701], [52.2701, 4.97], [52.27, 4.97]]; // ± 7 × 11 m
  assert.equal(vereenvoudigVlak('bos', klein), null);
  assert.deepEqual(vereenvoudigVlak('hoogbouw', klein), klein);
  const groot = [[52.27, 4.97], [52.27, 4.9705], [52.270005, 4.971], [52.271, 4.971], [52.271, 4.97], [52.27, 4.97]]; // knik van 0,6 m
  assert.deepEqual(vereenvoudigVlak('bos', groot), [[52.27, 4.97], [52.270005, 4.971], [52.271, 4.971], [52.271, 4.97], [52.27, 4.97]]);
});

test('vlakkenRond vindt ook een groot vlak (bbox hoger dan GROOT_LAT) waarvan de minlat ver naar het zuiden ligt', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE osm_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE vlak (id INTEGER PRIMARY KEY, soort TEXT NOT NULL, minlat REAL, minlon REAL, maxlat REAL, maxlon REAL, ring TEXT NOT NULL);
    CREATE INDEX vlak_min ON vlak (minlat, minlon);`);
  const ins = db.prepare('INSERT INTO vlak (soort, minlat, minlon, maxlat, maxlon, ring) VALUES (?,?,?,?,?,?)');
  ins.run('water', 52.0, 4.9, 52.5, 5.1, '[[52,4.9],[52,5.1],[52.5,5.1],[52,4.9]]');
  ins.run('bos', 52.299, 4.999, 52.3001, 5.0001, '[[52.299,4.999],[52.3001,5.0001],[52.299,5.0001],[52.299,4.999]]');
  assert.deepEqual(vlakkenRond(db, 52.3, 5.0, 25).map((v) => v.soort), ['water', 'bos']);
  assert.deepEqual(vlakkenRond(db, 52.6, 5.0, 25), []);
  db.close();
});
