// Ronde 3 Taak 9 (G11, L9): route naar de finish voor een door leiding gestopte patrouille + vlag in /api/patrol/status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { parseGpx } from '../server/geo/gpx.js';
import { haversineM } from '../server/geo/geo.js';

const overpass = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
const route = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8')).points;
const voordijk = overpass.elements.find((e) => e.id === 7048045).geometry;
const ll = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const finish = ll(route.at(-1));

async function withServer(fn, { fetchImpl } = {}) {
  const db = openDb(':memory:');
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const fetchOverpass = async (q) => (fetchImpl ? fetchImpl(q) : overpass);
  const { httpServer, io } = createApp({ db, config, fetchOverpass });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = async (p, body, token) => {
    const r = await fetch(base + p, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const get = async (p, token) => {
    const r = await fetch(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const leiding = (await post('/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const hikeId = repo.createHike({ name: 'Abcoude' });
  repo.setRoute(hikeId, route, 4000);
  const a = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const b = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const tokA = (await post('/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  const tokB = (await post('/api/auth/team', { code: 'BBBBBB', name: 'Kees', phone: '0622222222' })).body.token;
  assert.equal((await post(`/api/hikes/${hikeId}/activate`, {}, leiding)).status, 200);
  try { await fn({ repo, post, get, leiding, hikeId, a, b, tokA, tokB }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
const waitFor = async (cond) => { for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); };
const from = voordijk[0];
const url = (p = from) => `/api/patrol/naar-finish?from=${p.lat},${p.lon}`;

test('naar-finish: lopende patrouille 409; na stop door leiding pad over het wegennet naar het laatste routepunt', () => withServer(async (c) => {
  await waitFor(() => c.repo.getHikeGraph(c.hikeId));
  assert.equal((await c.get(url(), c.tokA)).status, 409, 'nog niet gestart');
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'start' }, c.leiding)).status, 200);
  const r409 = await c.get(url(), c.tokA);
  assert.equal(r409.status, 409);
  assert.equal(r409.body.error, 'Jullie tijd loopt nog');
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'stop' }, c.leiding)).status, 200);
  const r = await c.get(url(), c.tokA);
  assert.equal(r.status, 200);
  assert.equal(r.body.bijbenadering, false);
  assert.ok(r.body.pad.length > 2, 'pad over het wegennet');
  assert.ok(haversineM(ll(r.body.pad.at(-1)), finish) < 60, 'eindigt bij de finish');
  assert.deepEqual(r.body.pad[0], [from.lat, from.lon], 'begint precies bij de opgegeven positie');
  assert.deepEqual(r.body.finish, [finish.lat, finish.lon]);
  assert.ok(r.body.afstandM > 100);
  assert.equal(r.body.loopMin, Math.max(1, Math.round(r.body.afstandM / 5000 * 60)));
  // Alleen eigen team: het andere (lopende) team krijgt 409, leiding 403, zonder of met kapotte token 401.
  assert.equal((await c.get(url(), c.tokB)).status, 409);
  assert.equal((await c.get(url(), c.leiding)).status, 403);
  assert.equal((await c.get(url())).status, 401);
  assert.equal((await c.get(url(), 'x.y')).status, 401);
  // Geen gegevens van andere teams in het antwoord.
  assert.deepEqual(Object.keys(r.body).sort(), ['afstandM', 'bijbenadering', 'finish', 'loopMin', 'pad']);
  // Ongeldige positie
  assert.equal((await c.get('/api/patrol/naar-finish?from=x', c.tokA)).status, 400);
  // Buiten het kaartgebied: rechte lijn, bij benadering.
  // Positie 40 m naast de weg: het aanloopstuk telt mee in pad en afstand.
  const naast = { lat: from.lat + 40 / 111_195, lon: from.lon };
  const rn = await c.get(url(naast), c.tokA);
  assert.equal(rn.status, 200);
  assert.deepEqual(rn.body.pad[0], [naast.lat, naast.lon]);
  let som = 0;
  for (let i = 1; i < rn.body.pad.length; i++) som += haversineM(ll(rn.body.pad[i - 1]), ll(rn.body.pad[i]));
  assert.ok(Math.abs(rn.body.afstandM - som) <= 2, `afstand ${rn.body.afstandM} ≈ padlengte ${Math.round(som)}`);
  const ver = { lat: 52.40, lon: 4.95 };
  const r2 = await c.get(url(ver), c.tokA);
  assert.equal(r2.status, 200);
  assert.equal(r2.body.bijbenadering, true);
  assert.deepEqual(r2.body.pad, [[ver.lat, ver.lon], [finish.lat, finish.lon]]);
  assert.equal(r2.body.afstandM, Math.round(haversineM(ver, finish)));
  // Hervat → weer 409; na "Hike afronden" 403.
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'resume' }, c.leiding)).status, 200);
  assert.equal((await c.get(url(), c.tokA)).status, 409);
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'stop' }, c.leiding)).status, 200);
  assert.equal((await c.post(`/api/hikes/${c.hikeId}/finish`, {}, c.leiding)).status, 200);
  const r3 = await c.get(url(), c.tokA);
  assert.equal(r3.status, 403);
}));

test('naar-finish: zonder wegennet een rechte lijn bij benadering', (t) => withServer(async (c) => {
  t.mock.method(console, 'warn', () => {});
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'start' }, c.leiding)).status, 200);
  assert.equal((await c.post(`/api/teams/${c.a}/clock`, { action: 'stop' }, c.leiding)).status, 200);
  const r = await c.get(url(), c.tokA);
  assert.equal(r.status, 200);
  assert.equal(r.body.bijbenadering, true);
  assert.equal(r.body.pad.length, 2);
}, { fetchImpl: () => { throw new Error('down'); } }));

test('/api/patrol/status: naarFinish alleen na een stop door leiding (ook Stop alle), niet na een automatische finish', () => withServer(async (c) => {
  const st = async (tok) => (await c.get('/api/patrol/status', tok)).body.naarFinish;
  assert.equal(await st(c.tokA), false);
  assert.equal((await c.post(`/api/hikes/${c.hikeId}/clock`, { action: 'start' }, c.leiding)).status, 200);
  assert.equal(await st(c.tokA), false);
  // Automatische finish (by = auto) → geen route.
  c.repo.insertClockEvent({ teamId: c.b, type: 'stop', at: Date.now(), by: 'auto' });
  assert.equal(await st(c.tokB), false);
  // Stop alle → team A (nog lopend) krijgt de vlag; B was al gefinisht en blijft zonder.
  assert.equal((await c.post(`/api/hikes/${c.hikeId}/clock`, { action: 'stop' }, c.leiding)).status, 200);
  assert.equal(await st(c.tokA), true);
  assert.equal(await st(c.tokB), false);
  // Stop alle ongedaan → weer lopend, geen vlag.
  assert.equal((await c.post(`/api/hikes/${c.hikeId}/clock`, { action: 'undo_stop' }, c.leiding)).status, 200);
  assert.equal(await st(c.tokA), false);
}));
