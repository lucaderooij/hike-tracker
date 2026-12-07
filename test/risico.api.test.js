// Ronde 5 Taak 5 (I6, I7, P8): risico van checkpoints via de API, zonder vlakken, afgeronde hikes en de migratie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/junctions/rechtdoor_T.json', import.meta.url), 'utf8'));
const gpx = (pts) => '<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><name>T</name><trkseg>'
  + pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"></trkpt>`).join('') + '</trkseg></trk></gpx>';

/** Vlak rond een punt (± m), als [[lat, lon]]. */
const rond = (p, m) => { const dy = m / 111195, dx = m / (111195 * Math.cos((p.lat * Math.PI) / 180));
  return [[p.lat - dy, p.lon - dx], [p.lat - dy, p.lon + dx], [p.lat + dy, p.lon + dx], [p.lat + dy, p.lon - dx], [p.lat - dy, p.lon - dx]]; };

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  // osm.db-stub: soort per test te kiezen; null = geen osm.db, 'zonder' = osm.db zonder tabel vlak
  const stand = { soort: 'bos', vraag: 0 };
  const osmLocal = { query: () => null, status: () => ({ lokaal: null, job: { state: null } }),
    vlakBron: () => (stand.soort == null ? null : stand.soort === 'zonder' ? { vlakken: false, vlakkenRond: () => [] }
      : { vlakken: true, vlakkenRond: (lat, lon) => { stand.vraag++; return [{ soort: stand.soort, ring: rond({ lat, lon }, 300) }]; } }) };
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => fixture.overpass, osmLocal, now: () => 1000 });
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const call = async (method, path, body, type = 'application/json') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': type, authorization: `Bearer ${login.token}` },
      body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  try { await fn({ call, stand, repo: createRepo(db), deps: app.locals.deps }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
async function compute(call, id) {
  assert.equal((await call('POST', `/api/hikes/${id}/checkpoints/compute`)).status, 202);
  for (let i = 0; i < 200; i++) {
    const g = await call('GET', `/api/hikes/${id}/checkpoints/compute`);
    if (g.body.state !== 'bezig') { assert.equal(g.body.state, 'klaar', g.body.message); return; }
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('compute bleef bezig');
}
async function nieuweHike(call) {
  const id = (await call('POST', '/api/hikes', { name: 'Risico' })).body.id;
  assert.equal((await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml')).status, 200);
  return id;
}
const cpsVan = async (call, id) => (await call('GET', `/api/hikes/${id}`)).body.checkpoints;

test('berekenen en verplaatsen zetten het risico; de API geeft risico en risicoRedenen, nooit vlakken', () => withServer(async ({ call, stand }) => {
  const id = await nieuweHike(call);
  await compute(call, id);
  let cps = await cpsVan(call, id);
  assert.ok(cps.length > 0);
  for (const c of cps) { assert.equal(c.risico, 'hoog'); assert.deepEqual(c.risicoRedenen, ['onder bomen']); }
  assert.ok(!JSON.stringify(cps).includes('ring'), 'geen vlakken in de API');
  stand.soort = 'weiland';
  assert.equal((await call('PATCH', `/api/checkpoints/${cps[0].id}`, { lat: cps[0].lat, lon: cps[0].lon + 0.00001 })).status, 200);
  cps = await cpsVan(call, id);
  const verplaatst = cps.find((c) => c.risico === 'laag');
  assert.ok(verplaatst, 'verplaatst checkpoint opnieuw bepaald');
  assert.deepEqual(verplaatst.risicoRedenen, []);
  assert.equal(cps.filter((c) => c.risico === 'hoog').length, cps.length - 1, 'de andere blijven staan');
  // toevoegen
  const add = await call('POST', `/api/hikes/${id}/checkpoints`, { lat: cps[0].lat + 0.0001, lon: cps[0].lon });
  assert.equal(add.status, 200);
  assert.equal((await cpsVan(call, id)).find((c) => c.id === add.body.id).risico, 'laag');
}));

test('zonder vlak of zonder osm.db blijft het risico null, zonder fout', () => withServer(async ({ call, stand }) => {
  stand.soort = 'zonder';
  const id = await nieuweHike(call);
  await compute(call, id);
  for (const c of await cpsVan(call, id)) { assert.equal(c.risico, null); assert.deepEqual(c.risicoRedenen, []); }
  stand.soort = null;
  await compute(call, id);
  for (const c of await cpsVan(call, id)) assert.equal(c.risico, null);
}));

test('activeren vult een ontbrekend risico aan; een afgeronde hike wordt nooit herberekend', () => withServer(async ({ call, stand, deps, repo }) => {
  stand.soort = 'zonder';
  const id = await nieuweHike(call);
  await compute(call, id);
  assert.equal((await call('POST', `/api/hikes/${id}/teams`, { name: 'Rood', color: 'rood' })).status, 200);
  stand.soort = 'bos';
  assert.equal((await call('POST', `/api/hikes/${id}/activate`)).status, 200);
  assert.ok((await cpsVan(call, id)).every((c) => c.risico === 'hoog'));
  assert.equal((await call('POST', `/api/hikes/${id}/finish`)).status, 200);
  stand.soort = 'weiland'; stand.vraag = 0;
  assert.equal(deps.risico.zetVoorHike(id), 0);
  assert.equal(stand.vraag, 0);
  assert.ok(repo.listCheckpoints(id).every((c) => c.risico === 'hoog'));
}));

test('risicoStraal: standaard aan, valideert (400 bij een niet-boolean)', () => withServer(async ({ call }) => {
  const id = (await call('POST', '/api/hikes', { name: 'S' })).body.id;
  assert.equal((await call('GET', `/api/hikes/${id}`)).body.hike.settings.risicoStraal, true);
  const fout = await call('PATCH', `/api/hikes/${id}`, { settings: { risicoStraal: 'ja' } });
  assert.equal(fout.status, 400);
  assert.equal(fout.body.error, 'Ongeldige waarde voor ruimere straal bij hoog risico');
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { risicoStraal: false } })).status, 200);
  assert.equal((await call('GET', `/api/hikes/${id}`)).body.hike.settings.risicoStraal, false);
}));

test('een oude database migreert additief (kolommen erbij, rijen blijven)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ht-risico-'));
  try {
    const file = join(dir, 'oud.db');
    let db = openDb(file);
    db.exec('ALTER TABLE checkpoints DROP COLUMN risico; ALTER TABLE checkpoints DROP COLUMN risico_redenen;');
    const repo = createRepo(db);
    const h = repo.createHike({ name: 'Oud' });
    repo.replaceCheckpoints(h, [{ seq: 0, lat: 52, lon: 5 }]);
    db.close();
    db = openDb(file);
    const kol = db.prepare('PRAGMA table_info(checkpoints)').all().map((c) => c.name);
    assert.ok(kol.includes('risico') && kol.includes('risico_redenen'));
    const [cp] = createRepo(db).listCheckpoints(h);
    assert.equal(cp.lat, 52); assert.equal(cp.risico, null); assert.deepEqual(cp.risicoRedenen, []);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('activeren zonder vlak houdt een bestaande klasse (hoog blijft hoog)', () => withServer(async ({ call, stand }) => {
  const id = await nieuweHike(call);
  await compute(call, id); // bos → hoog
  assert.ok((await cpsVan(call, id)).every((c) => c.risico === 'hoog'));
  assert.equal((await call('POST', `/api/hikes/${id}/teams`, { name: 'Rood', color: 'rood' })).status, 200);
  stand.soort = 'zonder';
  assert.equal((await call('POST', `/api/hikes/${id}/activate`)).status, 200);
  for (const c of await cpsVan(call, id)) { assert.equal(c.risico, 'hoog'); assert.deepEqual(c.risicoRedenen, ['onder bomen']); }
}));
