// Ronde 2 Taak 1c: lokaal wegennet (import, opzoeken, dekking, bijwerken, inpluggen in osmData en API).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { importPbf, openOsmDb, parsePoly, bboxInPoly, wayKind, relSelected, createOsmLocal, kaartdataTekst, kaartdataRegels } from '../server/services/osmLocal.js';
import { createOsmData } from '../server/services/osmData.js';
import { buildOverpassQuery, buildGraph, privateAreas } from '../server/geo/osm.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { writePbf, writePoly } from './helpers/miniPbf.js';

const dir = mkdtempSync(join(tmpdir(), 'osmlocal-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
let seq = 0;
const put = (buf, ext = 'pbf') => { const p = join(dir, `f${++seq}.${ext}`); writeFileSync(p, buf); return p; };

// ---- mini-gebied bij Abcoude ----
const N = (id, lat, lon, tags) => ({ id, lat, lon, tags });
const NODES = [
  N(1, 52.2700, 4.9700), N(2, 52.2700, 4.9720), N(3, 52.2720, 4.9720),
  N(5, 52.2710, 4.9800), N(6, 52.2711, 4.9800), N(7, 52.2711, 4.9801),
  N(20, 52.2690, 4.9690), N(21, 52.2690, 4.9695), N(22, 52.2695, 4.9695), N(23, 52.2695, 4.9690),
  N(30, 52.2700, 4.9750), N(31, 52.2700, 4.9770), N(32, 52.2720, 4.9770), N(33, 52.2720, 4.9750),
  N(40, 52.2705, 4.9755), N(41, 52.2715, 4.9765),
  N(50, 52.2702, 4.9702, { amenity: 'bench' }), // niet-relevante knoop met tags
  N(60, 52.3000, 5.0000), N(61, 52.3001, 5.0001),
];
const WAYS = [
  { id: 10, refs: [1, 2], tags: { highway: 'residential' } },
  { id: 11, refs: [2, 3], tags: { highway: 'footway' } },
  { id: 12, refs: [5, 6, 7, 5], tags: { building: 'yes' } }, // niet geselecteerd
  { id: 13, refs: [20, 21, 22, 23, 20], tags: { landuse: 'farmyard', access: 'private' } }, // privéterrein (weg)
  { id: 14, refs: [30, 31, 32, 33, 30], tags: {} }, // alleen lid van relatie 100
  { id: 15, refs: [40, 41], tags: { highway: 'path' } }, // ligt in het privéterrein van relatie 100
  { id: 16, refs: [60, 61], tags: { highway: 'service' } }, // ver weg
];
const RELS = [
  { id: 100, tags: { type: 'multipolygon', landuse: 'residential', access: 'private' }, members: [{ type: 'way', ref: 14, role: 'outer' }] },
  { id: 101, tags: { type: 'multipolygon', landuse: 'forest' }, members: [{ type: 'way', ref: 12, role: 'outer' }] }, // niet privé
];
const SQUARE = writePoly('test', [{ pts: [[4.9, 52.2], [5.1, 52.2], [5.1, 52.4], [4.9, 52.4], [4.9, 52.2]] }]);
const AREA = { south: 52.2685, west: 4.9685, north: 52.2725, east: 4.9790 };

const pbfMini = (opts = {}) => put(writePbf({ nodes: NODES, ways: WAYS, relations: RELS, ...opts }));
function importMini(opts = {}, imp = {}) {
  const out = join(dir, `db${++seq}.db`);
  const meta = importPbf(pbfMini(opts), { polyText: SQUARE, region: 'test', regionName: 'Testland', out, now: () => 123, ...imp });
  return { out, meta };
}

test('import: alleen wegen en privéterreinen in de tabel; meta met replicatietijdstempel', () => {
  const { out, meta } = importMini();
  assert.equal(meta.replicationTimestamp, 1764892800);
  assert.equal(meta.regionName, 'Testland');
  const db = new DatabaseSync(out, { readOnly: true });
  const ways = db.prepare('SELECT id, kind FROM osm_way ORDER BY id').all().map((r) => [r.id, r.kind]);
  assert.deepEqual(ways, [[10, 1], [11, 1], [13, 2], [14, 0], [15, 1], [16, 1]]); // 12 (gebouw) niet
  assert.deepEqual(db.prepare('SELECT id FROM osm_rel').all().map((r) => r.id), [100]); // 101 niet
  assert.deepEqual(db.prepare('SELECT id FROM osm_way_rt ORDER BY id').all().map((r) => r.id), [10, 11, 13, 15, 16]);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'osm_%rt_%'").all().map((r) => r.name).sort();
  assert.deepEqual(tables, ['osm_meta', 'osm_rel', 'osm_rel_rt', 'osm_way', 'osm_way_rt', 'vlak']); // geen knopentabel; vlak: Ronde 5 Taak 4
  db.close();
  assert.equal(existsSync(out + '.tw'), false);
});

test('query(bbox): precies wat in het gebied ligt, Overpass-vorm, relatie met lidgeometrie', () => {
  const { out } = importMini();
  const o = openOsmDb(out);
  const j = o.query(AREA);
  o.close();
  assert.deepEqual(j.elements.map((e) => `${e.type}/${e.id}`), ['way/10', 'way/11', 'way/13', 'way/15', 'relation/100']);
  const w10 = j.elements[0];
  assert.deepEqual(w10, { type: 'way', id: 10, nodes: [1, 2], geometry: [{ lat: 52.27, lon: 4.97 }, { lat: 52.27, lon: 4.972 }], tags: { highway: 'residential' } });
  const rel = j.elements.at(-1);
  assert.deepEqual(rel.tags, { type: 'multipolygon', landuse: 'residential', access: 'private' });
  assert.equal(rel.members[0].role, 'outer');
  assert.equal(rel.members[0].geometry.length, 5);
  // privéterrein (relatie) en buildGraph ongewijzigd: pad 15 erin is niet telbaar, straat 10 wel
  assert.equal(privateAreas(j).length, 2);
  const g = buildGraph(j);
  assert.equal(g.ways.get(15).cls, 'uncountable');
  assert.equal(g.ways.get(10).cls, 'countable');
  // ander gebied: alleen weg 16
  const o2 = openOsmDb(out);
  assert.deepEqual(o2.query({ south: 52.2995, west: 4.9995, north: 52.3005, east: 5.0005 }).elements.map((e) => e.id), [16]);
  o2.close();
});

test('luid falen: ongesorteerd bestand, ontbrekende knoop, kapotte poly', () => {
  assert.throws(() => importMini({ sorted: false }), /niet op type en id gesorteerd/);
  assert.throws(() => importMini({ nodes: NODES.filter((n) => n.id !== 41) }), /1 knooppunten van wegen ontbreken/);
  assert.throws(() => importMini({}, { polyText: 'leeg\nEND\n' }), /poly/);
  const swapped = [...NODES]; [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assert.throws(() => importMini({ nodes: swapped }), /niet op id gesorteerd/);
});

// ---- selectie identiek aan buildOverpassQuery ----
/** Mini-evaluator van de Overpass-QL die buildOverpassQuery maakt: way/relation met ["k"] en ["k"~"re"]-filters. */
function overpassSelects(type, tags) {
  const q = buildOverpassQuery({ south: 0, west: 0, north: 1, east: 1 });
  const stmts = [...q.matchAll(/(way|relation)((?:\[[^\]]+\])+)\([^)]*\);/g)];
  assert.ok(stmts.length >= 9);
  return stmts.some(([, t, filters]) => t === type && [...filters.matchAll(/\["([^"]+)"(?:~"([^"]+)")?\]/g)]
    .every(([, k, re]) => tags[k] !== undefined && (!re || new RegExp(re).test(tags[k]))));
}
test('selectie lokaal = buildOverpassQuery (wegen en relaties, alle combinaties)', () => {
  let n = 0;
  for (const highway of [undefined, 'path']) for (const access of [undefined, 'private', 'no', 'yes', 'private;no', 'destination', 'nope'])
    for (const k of [null, 'landuse', 'leisure', 'amenity', 'barrier', 'building']) {
      const tags = {}; if (highway) tags.highway = highway; if (access) tags.access = access; if (k) tags[k] = 'x';
      assert.equal(wayKind(tags) > 0, overpassSelects('way', tags), `way ${JSON.stringify(tags)}`);
      assert.equal(relSelected(tags), overpassSelects('relation', tags), `relation ${JSON.stringify(tags)}`);
      n++;
    }
  assert.equal(n, 84);
});

// ---- dekking ----
test('dekking: hele bbox binnen de .poly, anders niet (grensgevallen)', () => {
  const sq = parsePoly(SQUARE);
  assert.equal(bboxInPoly(AREA, sq), true);
  assert.equal(bboxInPoly({ south: 52.35, west: 5.05, north: 52.45, east: 5.08 }, sq), false, 'deels buiten (noordrand)');
  assert.equal(bboxInPoly({ south: 52.5, west: 5.2, north: 52.6, east: 5.3 }, sq), false, 'helemaal buiten');
  assert.equal(bboxInPoly({ south: 52.1, west: 4.8, north: 52.5, east: 5.2 }, sq), false, 'bbox om de hele polygoon heen');
  // U-vorm: alle vier hoeken binnen, maar de inham loopt door de bbox
  const u = parsePoly(writePoly('u', [{ pts: [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]] }]));
  const box = { south: 0.5, west: 0.5, north: 2.5, east: 2.5 };
  assert.equal(bboxInPoly(box, u), false, 'inham door de bbox');
  assert.equal(bboxInPoly({ south: 0.2, west: 0.2, north: 0.8, east: 2.8 }, u), true, 'onder de inham');
  // gat (!-ring) in de bbox
  const holed = parsePoly(writePoly('g', [{ pts: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { hole: true, pts: [[4, 4], [5, 4], [5, 5], [4, 5]] }]));
  assert.equal(holed.rings[1].hole, true);
  assert.equal(bboxInPoly({ south: 3, west: 3, north: 6, east: 6 }, holed), false, 'gat in de bbox');
  assert.equal(bboxInPoly({ south: 4.2, west: 4.2, north: 4.8, east: 4.8 }, holed), false, 'bbox in het gat');
  assert.equal(bboxInPoly({ south: 6, west: 6, north: 9, east: 9 }, holed), true);
  // meerdere buitenringen (eilanden)
  const islands = parsePoly(writePoly('e', [{ pts: [[0, 0], [1, 0], [1, 1], [0, 1]] }, { pts: [[2, 0], [3, 0], [3, 1], [2, 1]] }]));
  assert.equal(bboxInPoly({ south: 0.2, west: 2.2, north: 0.8, east: 2.8 }, islands), true);
  assert.equal(bboxInPoly({ south: 0.2, west: 0.5, north: 0.8, east: 2.5 }, islands), false, 'over de zee tussen twee eilanden');
});

// ---- service: worker-import, status, dekking, bijwerken ----
const REGION = (base) => ({ id: 'testland', naam: 'Testland', pbfUrl: `${base}/testland-latest.osm.pbf`, md5Url: `${base}/testland-latest.osm.pbf.md5`, polyUrl: `${base}/testland.poly` });
const quiet = { error() {}, warn() {}, info() {} };
async function waitJob(local, ms = 20000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const s = local.status(); if (s.job.state !== 'bezig') return s; await new Promise((r) => setTimeout(r, 20)); }
  throw new Error('job bleef bezig');
}

test('service: zonder osm.db geen lokale data; importFile (worker) → status en query; deels gedekte bbox → null', async () => {
  const dataDir = mkdtempSync(join(dir, 'svc-'));
  const local = createOsmLocal({ dataDir, region: REGION('http://x'), log: quiet });
  assert.equal(local.query(AREA), null);
  assert.equal(local.status().lokaal, null);
  const steps = [];
  const meta = await local.importFile(pbfMini(), SQUARE, (p) => steps.push(p.procent));
  assert.equal(meta.highway, 4);
  assert.ok(steps.at(-1) === 100);
  const s = local.status();
  assert.deepEqual(s.lokaal, { regio: 'testland', regioNaam: 'Testland', bijgewerktOp: 1764892800000, verwerktOp: s.lokaal.verwerktOp,
    tekst: kaartdataTekst({ bijgewerktOp: 1764892800000, verwerktOp: s.lokaal.verwerktOp }),
    regels: kaartdataRegels({ regioNaam: 'Testland', bijgewerktOp: 1764892800000, verwerktOp: s.lokaal.verwerktOp }) });
  assert.equal(s.lokaal.regels.length, 3);
  assert.equal(s.lokaal.regels[0], 'Lokale kaartdata: Testland.');
  assert.ok(Math.abs(s.lokaal.verwerktOp - Date.now()) < 60000, 'ophaaldatum = moment van importeren');
  assert.match(s.lokaal.tekst, /^Kaartgegevens van 5 december 2025 \(Geofabrik\)\. Opgehaald op \d+ \w+ \d{4} om \d{2}:\d{2}\.$/);
  assert.equal(local.query(AREA).elements.length, 5);
  assert.equal(local.query({ ...AREA, north: 52.45 }), null, 'bbox steekt buiten de poly');
  assert.deepEqual(readdirSync(dataDir).sort(), ['osm.db']);
  local.close();
});

test('service: fout in de worker (ontbrekende knoop) → luide fout, oude data blijft', async () => {
  const dataDir = mkdtempSync(join(dir, 'svc-'));
  const local = createOsmLocal({ dataDir, region: REGION('http://x'), log: quiet });
  await local.importFile(pbfMini(), SQUARE);
  await assert.rejects(local.importFile(pbfMini({ nodes: NODES.slice(1) }), SQUARE), /ontbreken/);
  assert.equal(local.query(AREA).elements.length, 5);
  assert.deepEqual(readdirSync(dataDir).sort(), ['osm.db']);
  local.close();
});

test('kaartdataTekst: gegevensdatum + ophaaldatum in Nederlandse tijd; zonder gegevensdatum alleen "Opgehaald op"', () => {
  // 4 dec 2026 22:21 Amsterdam (= 21:21 UTC), opgehaald 5 dec 2026 12:46 Amsterdam (= 11:46 UTC)
  const data = Date.UTC(2026, 11, 4, 21, 21), opgehaald = Date.UTC(2026, 11, 5, 11, 46);
  assert.equal(kaartdataTekst({ bijgewerktOp: data, verwerktOp: opgehaald }),
    'Kaartgegevens van 4 december 2026 (Geofabrik). Opgehaald op 5 december 2026 om 12:46.');
  // grens: 23:30 UTC op 4 dec is in Amsterdam al 5 dec 00:30
  assert.equal(kaartdataTekst({ bijgewerktOp: Date.UTC(2026, 11, 4, 23, 30), verwerktOp: Date.UTC(2026, 6, 1, 22, 5) }),
    'Kaartgegevens van 5 december 2026 (Geofabrik). Opgehaald op 2 juli 2026 om 00:05.');
  assert.equal(kaartdataTekst({ bijgewerktOp: null, verwerktOp: opgehaald }), 'Opgehaald op 5 december 2026 om 12:46.');
});

test('service: osm.db zonder gegevensdatum → status toont alleen "Opgehaald op …"', async () => {
  const dataDir = mkdtempSync(join(dir, 'svc-'));
  const local = createOsmLocal({ dataDir, region: REGION('http://x'), log: quiet });
  await local.importFile(pbfMini({ timestamp: null }), SQUARE);
  const l = local.status().lokaal;
  assert.equal(l.bijgewerktOp, null);
  assert.match(l.tekst, /^Opgehaald op \d+ \w+ \d{4} om \d{2}:\d{2}\.$/);
  assert.equal(l.regels.length, 2);
  assert.equal(l.regels[1], l.tekst);
  local.close();
});

test('kaartdataRegels: regio, gegevensdatum en ophaaldatum elk op een eigen regel (na ronde 3)', () => {
  const data = Date.UTC(2026, 11, 4, 21, 21), opgehaald = Date.UTC(2026, 11, 5, 11, 46);
  assert.deepEqual(kaartdataRegels({ regioNaam: 'Nederland', bijgewerktOp: data, verwerktOp: opgehaald }),
    ['Lokale kaartdata: Nederland.', 'Kaartgegevens van 4 december 2026 (Geofabrik).', 'Opgehaald op 5 december 2026 om 12:46.']);
  assert.deepEqual(kaartdataRegels({ regioNaam: 'Nederland', bijgewerktOp: null, verwerktOp: opgehaald }),
    ['Lokale kaartdata: Nederland.', 'Opgehaald op 5 december 2026 om 12:46.']);
});

function fakeGeofabrik(files) {
  const hits = [];
  const srv = createServer((req, res) => {
    hits.push(req.url);
    const f = files[req.url.slice(1)];
    if (f == null) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-length': Buffer.byteLength(f) }); res.end(f);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, hits, base: `http://127.0.0.1:${srv.address().port}` })));
}

test('bijwerken: download (nep-server) → md5 → verwerken → omschakelen; PBF daarna weg; verse import wint', async () => {
  const pbf1 = writePbf({ nodes: NODES, ways: WAYS, relations: RELS, timestamp: 1764000000 });
  const ways2 = WAYS.map((w) => (w.id === 10 ? { ...w, tags: { highway: 'tertiary' } } : w));
  const pbf2 = writePbf({ nodes: NODES, ways: ways2, relations: RELS, timestamp: 1764892800 });
  const files = { 'testland-latest.osm.pbf': pbf1, 'testland-latest.osm.pbf.md5': createHash('md5').update(pbf1).digest('hex') + '  testland-latest.osm.pbf\n', 'testland.poly': SQUARE };
  const { srv, hits, base } = await fakeGeofabrik(files);
  try {
    const dataDir = mkdtempSync(join(dir, 'upd-'));
    const local = createOsmLocal({ dataDir, region: REGION(base), log: quiet });
    const j = local.startUpdate();
    assert.equal(j.state, 'bezig');
    assert.throws(() => local.startUpdate(), (e) => e.status === 409);
    let s = await waitJob(local);
    assert.equal(s.job.state, 'klaar', s.job.detail);
    assert.equal(s.job.procent, 100);
    assert.equal(s.lokaal.bijgewerktOp, 1764000000000);
    assert.equal(s.job.message, 'Kaartdata bijgewerkt (gegevens van 24 november 2025).');
    // zelfde bestand nog eens → al de nieuwste
    local.startUpdate(); s = await waitJob(local);
    assert.equal(s.job.state, 'klaar');
    assert.equal(s.job.message, 'Dit was al de nieuwste kaartdata (gegevens van 24 november 2025).');
    assert.deepEqual(readdirSync(dataDir).sort(), ['osm.db'], 'PBF en downloadmap verwijderd');
    assert.equal(local.query(AREA).elements[0].tags.highway, 'residential');
    // nieuwe versie op de server → bijwerken → nieuwe data direct zichtbaar
    files['testland-latest.osm.pbf'] = pbf2;
    files['testland-latest.osm.pbf.md5'] = createHash('md5').update(pbf2).digest('hex');
    local.startUpdate(); s = await waitJob(local);
    assert.equal(s.job.state, 'klaar');
    assert.equal(s.lokaal.bijgewerktOp, 1764892800000);
    assert.equal(s.job.message, 'Kaartdata bijgewerkt (gegevens van 5 december 2025).');
    assert.equal(local.query(AREA).elements[0].tags.highway, 'tertiary');
    // beschadigde download → mislukt, oude data blijft werken
    files['testland-latest.osm.pbf.md5'] = '0'.repeat(32);
    local.startUpdate(); s = await waitJob(local);
    assert.equal(s.job.state, 'mislukt');
    assert.match(s.job.message, /oude kaartdata blijft gewoon werken/);
    assert.match(s.job.detail, /beschadigd/);
    assert.equal(local.query(AREA).elements[0].tags.highway, 'tertiary');
    assert.deepEqual(readdirSync(dataDir).sort(), ['osm.db']);
    assert.ok(hits.includes('/testland.poly'));
    local.close();
  } finally { srv.close(); }
});

// ---- inpluggen in osmData.forRoute ----
const ROUTE = [{ lat: 52.2700, lon: 4.9700 }, { lat: 52.2720, lon: 4.9720 }];
test('osmData: lokaal gedekt → geen Overpass en niets in osm_cache; niet gedekt → Overpass (met cache)', async () => {
  const repo = createRepo(openDb(':memory:'));
  const calls = [];
  const fetchOverpass = async (q) => { calls.push(q); return { elements: [{ type: 'way', id: 999 }] }; };
  let covered = true;
  const local = { query: (bbox) => (covered ? { elements: [{ type: 'way', id: 1, bbox }] } : null) };
  const osm = createOsmData({ repo, fetchOverpass, local });
  const j = await osm.forRoute(ROUTE);
  assert.equal(j.elements[0].id, 1);
  assert.deepEqual(j.elements[0].bbox, JSON.parse(osm.bboxKey(ROUTE)), 'bbox = route + 1500 m');
  assert.equal(calls.length, 0);
  assert.equal(osm.cached(ROUTE), false, 'lokale data niet in osm_cache');
  covered = false;
  assert.equal((await osm.forRoute(ROUTE)).elements[0].id, 999);
  assert.equal(calls.length, 1);
  assert.equal(osm.cached(ROUTE), true);
  // een oude Overpass-cachetreffer overstemt een (nieuwe) lokale import niet
  covered = true;
  assert.equal((await osm.forRoute(ROUTE)).elements[0].id, 1);
  // kapotte lokale data → terugval op Overpass/cache i.p.v. een fout
  const broken = createOsmData({ repo, fetchOverpass, local: { query() { throw new Error('kapot'); } }, log: quiet });
  assert.equal((await broken.forRoute(ROUTE)).elements[0].id, 999);
});

// ---- API ----
test('API: GET /api/osm (status) en POST /api/osm/bijwerken alleen voor leiding', async () => {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  let started = 0;
  const osmLocal = { query: () => null, status: () => ({ lokaal: { regio: 'netherlands', regioNaam: 'Nederland', bijgewerktOp: 1764892800000 }, job: { state: started ? 'bezig' : null } }),
    startUpdate: () => { started++; if (started > 1) throw Object.assign(new Error('De kaartdata wordt al bijgewerkt'), { status: 409 }); return { state: 'bezig', procent: 0 }; } };
  const { httpServer, io } = createApp({ db: openDb(':memory:'), config, fetchOverpass: async () => ({ elements: [] }), osmLocal });
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/osm')).status, 401);
    const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
    const h = { authorization: `Bearer ${login.token}` };
    const st = await fetch(base + '/api/osm', { headers: h });
    assert.equal(st.status, 200);
    assert.equal((await st.json()).lokaal.regioNaam, 'Nederland');
    const p = await fetch(base + '/api/osm/bijwerken', { method: 'POST', headers: h });
    assert.equal(p.status, 202);
    assert.equal((await p.json()).job.state, 'bezig');
    const p2 = await fetch(base + '/api/osm/bijwerken', { method: 'POST', headers: h });
    assert.equal(p2.status, 409);
    assert.equal((await p2.json()).error, 'De kaartdata wordt al bijgewerkt');
  } finally { io.close(); await new Promise((r) => httpServer.close(r)); }
});

// ---- fixronde 1: robuust downloaden ----
const fakeFetch = (pbfBody) => async (url, { signal } = {}) => {
  const files = { 'x.poly': SQUARE, 'x.md5': 'a'.repeat(32) };
  const name = url.endsWith('.poly') ? 'x.poly' : url.endsWith('.md5') ? 'x.md5' : null;
  if (name) return { ok: true, status: 200, headers: { get: () => null }, text: async () => files[name] };
  return { ok: true, status: 200, headers: { get: () => '3000' }, body: pbfBody(signal) };
};
const R = { id: 'testland', naam: 'Testland', pbfUrl: 'http://f/t.pbf', md5Url: 'http://f/t.md5', polyUrl: 'http://f/t.poly' };
const slow = async function* () { for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 30)); yield new Uint8Array(1000); } };

test('bijwerken: schrijffout tijdens de download → mislukt, server blijft leven', async () => {
  const dataDir = mkdtempSync(join(dir, 'io-'));
  // maak het doelpad een map, zodat createWriteStream faalt terwijl de download op het netwerk wacht
  const freeBytes = (d) => { mkdirSync(join(d, 'osm-download', 'testland-latest.osm.pbf'), { recursive: true }); return 1e12; };
  const local = createOsmLocal({ dataDir, region: R, fetchImpl: fakeFetch(slow), freeBytes, log: quiet });
  local.startUpdate();
  const s = await waitJob(local);
  assert.equal(s.job.state, 'mislukt');
  assert.match(s.job.message, /oude kaartdata blijft gewoon werken/);
  assert.deepEqual(readdirSync(dataDir), []);
  local.close();
});

test('bijwerken: vastgelopen download → na de idle-tijd mislukt (niet eeuwig bezig)', async () => {
  const dataDir = mkdtempSync(join(dir, 'idle-'));
  const hang = async function* () { yield new Uint8Array(10); await new Promise(() => {}); };
  const local = createOsmLocal({ dataDir, region: R, fetchImpl: fakeFetch(hang), idleMs: 150, freeBytes: () => 1e12, log: quiet });
  local.startUpdate();
  const s = await waitJob(local, 5000);
  assert.equal(s.job.state, 'mislukt');
  assert.match(s.job.detail, /geen data binnen/);
  local.close();
});

test('bijwerken: te weinig schijfruimte → duidelijke melding, geen download', async () => {
  const dataDir = mkdtempSync(join(dir, 'vol-'));
  let fetched = 0;
  const local = createOsmLocal({ dataDir, region: R, fetchImpl: async (...a) => { fetched++; return fakeFetch(slow)(...a); }, freeBytes: () => 1.5 * 1024 ** 3, log: quiet });
  local.startUpdate();
  const s = await waitJob(local);
  assert.equal(s.job.state, 'mislukt');
  assert.match(s.job.message, /Te weinig vrije schijfruimte.*1,5 GB vrij.*ongeveer 5 GB/);
  assert.equal(fetched, 0);
  local.close();
});
