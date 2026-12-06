// Ronde 4 Taak 12 (H11, M9): adaptief afstrepen werkt en is zichtbaar alleen met de servervlag HT_GPS_ADAPTIEF=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { createAlertLoop } from '../server/services/alertLoop.js';
import { createApp } from '../server/app.js';
import { loadConfig, gpsAdaptiefToegestaan } from '../server/config.js';

/** Draai fn met HT_GPS_ADAPTIEF = waarde (undefined = niet gezet) en zet de oude waarde daarna terug. */
async function metVlag(waarde, fn) {
  const oud = process.env.HT_GPS_ADAPTIEF;
  if (waarde === undefined) delete process.env.HT_GPS_ADAPTIEF; else process.env.HT_GPS_ADAPTIEF = waarde;
  try { return await fn(); } finally {
    if (oud === undefined) delete process.env.HT_GPS_ADAPTIEF; else process.env.HT_GPS_ADAPTIEF = oud;
  }
}

const T0 = 1e12 - 4e7, M = 60000;
const offM = (p, n, e) => ({ lat: p.lat + n / 111195, lon: p.lon + e / (111195 * Math.cos(p.lat * Math.PI / 180)) });
const at = (i) => ({ lat: 52.3 + i * 0.001, lon: 4.95 });

// Zelfde scenario als test/adaptief.tracking.test.js: rechte route, checkpoint op 222 m, laatste fix 20 m oost met a = 25.
function rechte(settings) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'Test' });
  repo.setRoute(hikeId, [at(0), at(10)].map((p) => [p.lat, p.lon]), 1112);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...at(2), routeDistanceM: 222.4 }]);
  repo.setHikeStatus(hikeId, 'active');
  if (settings) repo.updateHike(hikeId, { settings });
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const tracking = createTracking({ repo, realtime: null, now: () => 1e12 });
  tracking.ingest({ role: 'team', teamId, hikeId }, [{ ...at(0), accuracy: 5, ts: T0 }, { ...at(1), accuracy: 5, ts: T0 + M },
    { ...offM(at(2), 0, 20), accuracy: 25, ts: T0 + 2 * M }]);
  return repo.listHits(teamId).map((h) => h.checkpointSeq);
}

test('vlag wordt bij elke aanroep gelezen: alleen "1" telt', () => metVlag(undefined, async () => {
  assert.equal(gpsAdaptiefToegestaan(), false);
  await metVlag('0', () => assert.equal(gpsAdaptiefToegestaan(), false));
  await metVlag('true', () => assert.equal(gpsAdaptiefToegestaan(), false));
  await metVlag('1', () => assert.equal(gpsAdaptiefToegestaan(), true));
}));

test('afstrepen: zonder vlag heeft gpsAdaptief: true geen effect (zelfde hits als uit); met vlag de extra hit', async () => {
  await metVlag(undefined, () => {
    assert.deepEqual(rechte(null), []);
    assert.deepEqual(rechte({ gpsAdaptief: true }), []); // zonder vlag: zoals uit
  });
  await metVlag('1', () => {
    assert.deepEqual(rechte(null), []);
    assert.deepEqual(rechte({ gpsAdaptief: true }), [0]); // met vlag: zoals nu
  });
});

// "Van de route": fixes op ≈ 60 m met a = 30. Vast: telt als van de route; adaptief: onzeker, dus geen melding.
function offRoute(settings) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'T', settings: { alertMinutes: 60, ...settings } });
  repo.setRoute(hikeId, [[52, 4.9], [52.01, 4.9]], 1112);
  repo.replaceCheckpoints(hikeId, [2, 5, 8].map((i, seq) => ({ seq, lat: 52 + i / 1000, lon: 4.9, routeDistanceM: i * 111.2 })));
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  repo.setHikeStatus(hikeId, 'active', T0);
  repo.insertClockEvent({ teamId, type: 'start', at: T0 });
  const clock = { t: T0 }, emits = [];
  const realtime = { emitAlert: (h, a) => emits.push(a) };
  const tracking = createTracking({ repo, realtime, now: () => clock.t });
  const loop = createAlertLoop({ repo, realtime, tracking, now: () => clock.t, startupGraceMs: 0 });
  const fix = (min, lon, acc) => repo.insertFixes([{ hikeId, teamId, lat: 52.003, lon, accuracy: acc, ts: T0 + min * M, receivedAt: T0 + min * M }]);
  fix(0, 4.9, 5); for (let m = 1; m <= 8; m++) fix(m, 4.900876, 30);
  clock.t = T0 + 8 * M; loop.tick();
  return emits.filter((a) => a.kind === 'off_route').length;
}

test('van de route (alertLoop): zonder vlag heeft gpsAdaptief: true geen effect; met vlag wel', async () => {
  await metVlag(undefined, () => {
    assert.equal(offRoute({}), 1);
    assert.equal(offRoute({ gpsAdaptief: true }), 1);
  });
  await metVlag('1', () => {
    assert.equal(offRoute({}), 1);
    assert.equal(offRoute({ gpsAdaptief: true }), 0);
  });
});

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({ elements: [] }), now: () => 1000 });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try { await fn({ call, repo }); } finally { io.close(); await new Promise((r) => httpServer.close(r)); }
}

test('GET /api/hikes/:id: functies.gpsAdaptief volgt de vlag (zonder vlag geen schakelaar in beheer)', () => withServer(async ({ call }) => {
  const { body: { id } } = await call('POST', '/api/hikes', { name: 'H' });
  await metVlag(undefined, async () => {
    const r = await call('GET', `/api/hikes/${id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.functies, { gpsAdaptief: false });
  });
  await metVlag('1', async () => {
    assert.deepEqual((await call('GET', `/api/hikes/${id}`)).body.functies, { gpsAdaptief: true });
  });
}));

test('opslaan van instellingen zonder vlag laat een opgeslagen gpsAdaptief staan (ook als de client false meestuurt)', () => withServer(async ({ call, repo }) => {
  const { body: { id } } = await call('POST', '/api/hikes', { name: 'H' });
  await metVlag('1', async () => {
    assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: true } })).status, 200);
  });
  assert.equal(repo.getHike(id).settings.gpsAdaptief, true);
  await metVlag(undefined, async () => {
    // zoals de beheerpagina zonder schakelaar: alleen andere instellingen
    assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { radiusM: 30, patrolMap: true } })).status, 200);
    assert.equal(repo.getHike(id).settings.gpsAdaptief, true);
    assert.equal(repo.getHike(id).settings.radiusM, 30);
    // een oude client die false meestuurt, overschrijft de opgeslagen waarde ook niet
    assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { radiusM: 25, gpsAdaptief: false } })).status, 200);
    assert.equal(repo.getHike(id).settings.gpsAdaptief, true);
    assert.equal(repo.getHike(id).settings.radiusM, 25);
    // ongeldige waarde blijft een fout
    assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: 'ja' } })).status, 400);
  });
  await metVlag('1', async () => {
    assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: false } })).status, 200);
    assert.equal(repo.getHike(id).settings.gpsAdaptief, false);
  });
}));
