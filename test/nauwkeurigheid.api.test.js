// Ronde 4 Taak 4: nauwkeurigheidskaart — verwerken, inhalen, opvragen, privacy en toegang.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { signToken } from '../server/auth.js';
import { createNauwkeurigheidKaart, klokVenster } from '../server/services/nauwkeurigheidKaart.js';
import { celVan } from '../server/logic/nauwkeurigheidKaart.js';

const T0 = 1_000_000_000_000;
const DLAT = 1 / 111_320;

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: T0 };
  const { app, httpServer, io } = createApp({ db, config, now: () => clock.t });
  const nk = app.locals.deps.nauwkeurigheidKaart;
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const call = async (method, path, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${login.token}`, ...headers } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try { await fn({ base, call, repo, clock, db, nk }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

// Vak A: drie patrouilles, elk 15 metingen (10 s uit elkaar) → zichtbaar. Vak B (200 m noord): alleen patrouille 1 en 2,
// elk 20 metingen → 40 metingen maar 2 bijdragen → onzichtbaar.
const A = celVan(52.2, 4.9);
const B = celVan(52.2 + 200 * DLAT, 4.9);
function hikeMetFixes(repo, name, { start = T0 } = {}) {
  const hikeId = repo.createHike({ name, date: '2026-12-06' });
  repo.setRoute(hikeId, [[A.lat, A.lon], [B.lat, B.lon]], 300);
  const teams = ['rood', 'geel', 'blauw'].map((color, i) => {
    const id = repo.createTeam({ hikeId, name: `Patrouille ${color}`, color, code: `${color[0]}${hikeId}XXXXX`.slice(0, 6).toUpperCase() });
    repo.claimTeam(id, start);
    repo.insertClockEvent({ teamId: id, type: 'start', at: start });
    const fx = [];
    for (let k = 0; k < 15; k++) fx.push({ hikeId, teamId: id, lat: A.lat, lon: A.lon, accuracy: 4 + i, ts: start + 1000 + k * 10_000 });
    if (i < 2) for (let k = 0; k < 20; k++) fx.push({ hikeId, teamId: id, lat: B.lat, lon: B.lon, accuracy: 20, ts: start + 400_000 + k * 10_000 });
    repo.insertFixes(fx);
    return id;
  });
  // Leidingfixes tellen nooit mee.
  repo.insertFixes([{ hikeId, teamId: null, leidingName: 'Anna', lat: A.lat, lon: A.lon, accuracy: 99, ts: start + 5000 }]);
  // Wegennet langs A–B: dan is er ook "gemeten".
  repo.setHikeGraph(hikeId, JSON.stringify({ nodes: [[A.lat - 0.001, A.lon], [B.lat + 0.001, B.lon]],
    edges: [[0, 1, 500]] }), '[]', start);
  return { hikeId, teams };
}

const alleSleutels = (x, out = new Set()) => {
  if (Array.isArray(x)) x.forEach((y) => alleSleutels(y, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); alleSleutels(v, out); }
  return out;
};
const alleGetallen = (x, out = []) => {
  if (Array.isArray(x)) x.forEach((y) => alleGetallen(y, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((v) => alleGetallen(v, out));
  else if (typeof x === 'number') out.push(x);
  return out;
};

test('afronden verwerkt de hike één keer; sleuteltest; vak met 2 bijdragen onzichtbaar; toegang', () =>
  withServer(async ({ base, call, repo, clock, db, nk }) => {
    const leeg = await call('GET', '/api/nauwkeurigheid/kaart');
    assert.equal(leeg.status, 200);
    assert.deepEqual(leeg.body, { vakken: [], hikes: 0, celM: 50 });

    const { hikeId, teams } = hikeMetFixes(repo, 'Geheime hike');
    assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
    // Lopende hike: nooit in de kaart, ook niet via inhalen.
    createNauwkeurigheidKaart({ repo }).inhalen();
    assert.equal((await call('GET', '/api/nauwkeurigheid/kaart')).body.hikes, 0);
    clock.t = T0 + 3_600_000;
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
    await nk.wachtOpVerwerking();

    const r = await call('GET', '/api/nauwkeurigheid/kaart');
    assert.equal(r.status, 200);
    assert.equal(r.body.hikes, 1);
    assert.equal(r.body.vakken.length, 1, 'alleen vak A; vak B (2 bijdragen, 40 metingen) ontbreekt');
    const v = r.body.vakken[0];
    assert.deepEqual({ lat: v.lat, lon: v.lon, n: v.n, p: v.p }, { lat: A.lat, lon: A.lon, n: 45, p: 3 });
    assert.deepEqual(v.gemeld, [67, 33, 0, 0, 0]);
    assert.deepEqual(v.gemeten, [100, 0, 0, 0, 0]);
    const cellB = db.prepare('SELECT bijdragen, n FROM nk_cel WHERE sleutel = ?').get(B.sleutel);
    assert.deepEqual({ ...cellB }, { bijdragen: 2, n: 40 }, 'vak B bestaat wel, met 2 bijdragen');

    // Sleuteltest: alleen deze sleutels, nergens id's, tijden of namen.
    assert.deepEqual([...alleSleutels(r.body)].sort(), ['celM', 'gemeld', 'gemeten', 'hikes', 'lat', 'lon', 'n', 'p', 'vakken']);
    const tekst = JSON.stringify(r.body);
    assert.doesNotMatch(tekst, /hike_?id|team|ts|naam|name|Geheime|Patrouille|Anna|bijdragen|sleutel|verwerkt/i);
    assert.ok(alleGetallen(r.body).every((x) => x < 1e9), 'geen tijdstempels');
    // p is een opgeteld aantal (3 patrouilles) en kan toevallig gelijk zijn aan een team-id; los gecontroleerd hierboven.
    const zonderP = { ...r.body, vakken: r.body.vakken.map(({ p, ...rest }) => rest) };
    assert.ok(!alleGetallen(zonderP).some((x) => teams.includes(x) && x !== 1 && x !== 50), 'geen team-id');

    // Dubbel: tweede keer afronden mag niet, opnieuw verwerken/inhalen (opnieuw opstarten) verandert niets.
    assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 409);
    const svc2 = createNauwkeurigheidKaart({ repo });
    assert.equal(svc2.verwerkHike(hikeId), false);
    assert.deepEqual(svc2.inhalen(), { verwerkt: 0 });
    assert.deepEqual((await call('GET', '/api/nauwkeurigheid/kaart')).body, r.body);

    // Verwijderen: vakken blijven staan (M5).
    assert.equal((await call('DELETE', `/api/hikes/${hikeId}`)).status, 200);
    assert.deepEqual((await call('GET', '/api/nauwkeurigheid/kaart')).body, r.body);

    // Toegang (M3).
    assert.equal((await fetch(base + '/api/nauwkeurigheid/kaart')).status, 401);
    const team = signToken({ role: 'team', teamId: 1, hikeId: 1 }, 's');
    assert.equal((await fetch(base + '/api/nauwkeurigheid/kaart', { headers: { authorization: `Bearer ${team}` } })).status, 403);
  }));

test('inhalen bij opstarten: bestaande afgeronde hikes; concept en actief niet; zonder wegennet alleen gemeld', () =>
  withServer(async ({ repo }) => {
    const oud = hikeMetFixes(repo, 'Oud');
    repo.setHikeStatus(oud.hikeId, 'finished', T0 + 3_600_000);
    const concept = hikeMetFixes(repo, 'Concept');
    const actief = hikeMetFixes(repo, 'Actief'); repo.setHikeStatus(actief.hikeId, 'active');
    const svc = createNauwkeurigheidKaart({ repo });
    assert.deepEqual(svc.inhalen(), { verwerkt: 1 });
    assert.deepEqual(svc.inhalen(), { verwerkt: 0 });
    const k = svc.kaart();
    assert.equal(k.hikes, 1);
    assert.equal(k.vakken.length, 1);
    assert.equal(k.vakken[0].n, 45);
    assert.ok(concept.hikeId && actief.hikeId);
  }));

test('zonder wegennet: gemeten is null', () =>
  withServer(async ({ repo, db }) => {
    const h = hikeMetFixes(repo, 'Zonder');
    db.prepare('DELETE FROM hike_graph WHERE hike_id = ?').run(h.hikeId);
    repo.setHikeStatus(h.hikeId, 'finished', T0 + 3_600_000);
    const svc = createNauwkeurigheidKaart({ repo });
    assert.equal(svc.verwerkHike(h.hikeId), true);
    assert.equal(svc.kaart().vakken[0].gemeten, null);
  }));

test('migratie is additief: oude database zonder nk-tabellen start en krijgt ze', () => {
  const db = openDb(':memory:');
  db.exec('DROP TABLE nk_cel; DROP TABLE nk_hike;');
  // opnieuw migreren zoals bij opstarten van een oude database
  return import('../server/db/index.js').then(({ migrate }) => {
    migrate(db); migrate(db);
    const namen = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'nk_%' ORDER BY name").all().map((r) => r.name);
    assert.deepEqual(namen, ['nk_cel', 'nk_hike']);
  });
});

test('klokVenster: klokvenster; terugval naar alle fixes tot het afronden als de klok nooit liep of geen fix bevat', () => {
  const fx = [{ ts: 100 }, { ts: 200 }, { ts: 300 }];
  assert.deepEqual(klokVenster([{ type: 'start', at: 150 }, { type: 'stop', at: 250 }], fx, 1000), { van: 150, tot: 250 });
  assert.deepEqual(klokVenster([{ type: 'start', at: 150 }], fx, 1000), { van: 150, tot: 1000 });
  assert.deepEqual(klokVenster([], fx, 1000), { van: -Infinity, tot: 1000 });
  // Klok pas achteraf gestart en gestopt (na de laatste fix): terugval.
  assert.deepEqual(klokVenster([{ type: 'start', at: 500 }, { type: 'stop', at: 600 }], fx, 1000), { van: -Infinity, tot: 1000 });
});

test('verwerken na afronden gebeurt na het antwoord (niet synchroon)', () =>
  withServer(async ({ repo, nk }) => {
    const h = hikeMetFixes(repo, 'Later');
    repo.setHikeStatus(h.hikeId, 'finished', T0 + 3_600_000);
    const p = nk.planVerwerking(h.hikeId);
    assert.equal(nk.kaart().hikes, 0, 'nog niet verwerkt direct na plannen');
    assert.equal(nk.planVerwerking(h.hikeId) instanceof Promise, true);
    await nk.wachtOpVerwerking();
    assert.equal(await p, true);
    assert.equal(nk.kaart().hikes, 1, 'twee keer plannen telt één keer');
    assert.equal(nk.kaart().vakken[0].n, 45);
  }));

test('hergebruikt hike-id: na verwijderen wordt een nieuwe hike met hetzelfde id wel verwerkt', () =>
  withServer(async ({ call, repo, clock, nk, db }) => {
    const a = hikeMetFixes(repo, 'Eerste');
    assert.equal((await call('POST', `/api/hikes/${a.hikeId}/activate`)).status, 200);
    clock.t = T0 + 3_600_000;
    assert.equal((await call('POST', `/api/hikes/${a.hikeId}/finish`)).status, 200);
    await nk.wachtOpVerwerking();
    assert.equal((await call('DELETE', `/api/hikes/${a.hikeId}`)).status, 200);
    const b = hikeMetFixes(repo, 'Tweede', { start: clock.t });
    assert.equal(b.hikeId, a.hikeId, 'zelfde id (geen AUTOINCREMENT)');
    assert.equal((await call('POST', `/api/hikes/${b.hikeId}/activate`)).status, 200);
    clock.t += 3_600_000;
    assert.equal((await call('POST', `/api/hikes/${b.hikeId}/finish`)).status, 200);
    await nk.wachtOpVerwerking();
    const k = nk.kaart();
    assert.equal(k.hikes, 2);
    assert.equal(k.vakken[0].n, 90);
    // Ook de tweede verwijderen: geen botsing in nk_hike, telling blijft 2.
    assert.equal((await call('DELETE', `/api/hikes/${b.hikeId}`)).status, 200);
    assert.equal(nk.kaart().hikes, 2);
    assert.deepEqual(db.prepare('SELECT hike_id FROM nk_hike ORDER BY hike_id').all().map((r) => r.hike_id), [-2, -1]);
  }));
