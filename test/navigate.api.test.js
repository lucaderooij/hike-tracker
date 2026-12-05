import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { parseGpx } from '../server/geo/gpx.js';
import { createWalkGraph } from '../server/services/walkGraph.js';

const overpass = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
const route = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8')).points;
const voordijk = overpass.elements.find((e) => e.id === 7048045).geometry;

async function withServer(fn, { db = openDb(':memory:'), fetchImpl } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const calls = { n: 0 };
  const fetchOverpass = async (q) => { calls.n++; return fetchImpl ? fetchImpl(q) : overpass; };
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = (p, body, token) => fetch(base + p, { method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const leiding = (await (await post('/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).json()).token;
  const get = async (p, token = leiding) => {
    const r = await fetch(base + p, { headers: { authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json() };
  };
  try { await fn({ base, repo, post, get, leiding, calls, deps: app.locals.deps }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

const setupHike = async ({ repo, post, leiding }) => {
  const hikeId = repo.createHike({ name: 'Abcoude' });
  repo.setRoute(hikeId, route, 4000);
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'ABC234' });
  // Ronde 2 Taak 9: aanmelden vóór activeren (anders zet activeren het team uit).
  assert.equal((await post('/api/auth/team', { code: 'ABC234', name: 'Piet', phone: '0611111111' })).status, 200);
  const r = await post(`/api/hikes/${hikeId}/activate`, {}, leiding);
  assert.equal(r.status, 200);
  return { hikeId, teamId };
};
const waitFor = async (cond) => { for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); };

test('navigate: path + distance with team location; graph stored after activate', () => withServer(async (ctx) => {
  const { repo, get, calls } = ctx;
  const { hikeId, teamId } = await setupHike(ctx);
  await waitFor(() => repo.getHikeGraph(hikeId));
  assert.ok(repo.getHikeGraph(hikeId), 'graph stored after activation');
  assert.equal(calls.n, 1);
  const to = voordijk.at(-1), from = voordijk[0];
  let r = await get(`/api/hikes/${hikeId}/navigate?from=${from.lat},${from.lon}&teamId=${teamId}`);
  assert.equal(r.status, 404); assert.equal(r.body.error, 'Nog geen locatie van Rood');
  repo.insertFixes([{ hikeId, teamId, lat: to.lat, lon: to.lon, ts: 123456 }]);
  r = await get(`/api/hikes/${hikeId}/navigate?from=${from.lat},${from.lon}&teamId=${teamId}`);
  assert.equal(r.status, 200);
  assert.ok(r.body.path.length > 2 && r.body.distanceM > 100, JSON.stringify(r.body).slice(0, 200));
  assert.equal(r.body.teamFixTs, 123456);
  assert.equal(r.body.walkMin, Math.round(r.body.distanceM / 5000 * 60));
  assert.equal(r.body.bikeMin, Math.round(r.body.distanceM / 15000 * 60));
  r = await get(`/api/hikes/${hikeId}/navigate?from=52.40,4.95&teamId=${teamId}`);
  assert.equal(r.status, 422); assert.equal(r.body.error, 'Buiten het kaartgebied — gebruik Google Maps');
  assert.equal((await get(`/api/hikes/${hikeId}/navigate?from=x&teamId=${teamId}`)).status, 400);
  assert.equal(calls.n, 1);
}));

test('navigate: patrol token → 403, no token → 401', () => withServer(async (ctx) => {
  const { hikeId, teamId } = await setupHike(ctx);
  const team = (await (await ctx.post('/api/auth/team', { code: 'ABC234', name: 'Piet', phone: '06 11111111' })).json()).token;
  assert.ok(team);
  assert.equal((await ctx.get(`/api/hikes/${hikeId}/navigate?from=52.27,4.96&teamId=${teamId}`, team)).status, 403);
  assert.equal((await fetch(`${ctx.base}/api/hikes/${hikeId}/navigate?from=52.27,4.96&teamId=${teamId}`)).status, 401);
}));

test('navigate: no graph → 503, activation not blocked; retry with backoff', (t) => withServer(async (ctx) => {
  t.mock.method(console, 'warn', () => {});
  const { repo, get, calls } = ctx;
  const { hikeId, teamId } = await setupHike(ctx); // fetch faalt, activeren lukt toch
  repo.insertFixes([{ hikeId, teamId, lat: voordijk[0].lat, lon: voordijk[0].lon, ts: 1 }]);
  await waitFor(() => calls.n >= 1);
  const r = await get(`/api/hikes/${hikeId}/navigate?from=${voordijk[0].lat},${voordijk[0].lon}&teamId=${teamId}`);
  assert.equal(r.status, 503); assert.equal(r.body.error, 'Kaartgegevens nog niet beschikbaar');
  await get(`/api/hikes/${hikeId}/navigate?from=52.27,4.96&teamId=${teamId}`);
  assert.equal(calls.n, 1, 'during backoff no new Overpass request');
}, { fetchImpl: () => { throw new Error('down'); } }));

test('graph survives restart: no new Overpass request', async () => {
  const db = openDb(':memory:');
  let hikeId;
  await withServer(async (ctx) => {
    ({ hikeId } = await setupHike(ctx));
    await waitFor(() => ctx.repo.getHikeGraph(hikeId));
  }, { db });
  const repo = createRepo(db);
  let n = 0;
  const wg = createWalkGraph({ repo, fetchOverpass: async () => { n++; return overpass; } });
  const g = await wg.ensure(hikeId);
  assert.ok(g?.nodes.length > 1000);
  assert.equal(n, 0);
});

test('walkGraph: one in-flight fetch per hike; retries after backoff', async () => {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'X' });
  repo.setRoute(hikeId, route, 4000);
  repo.setHikeStatus(hikeId, 'active');
  const timers = [];
  let n = 0, fail = true;
  const wg = createWalkGraph({ repo, setTimer: (f, ms) => timers.push({ f, ms }),
    fetchOverpass: async () => { n++; if (fail) throw new Error('down'); return overpass; } });
  const origWarn = console.warn; console.warn = () => {};
  try {
    const [a, b] = await Promise.all([wg.ensure(hikeId), wg.ensure(hikeId)]);
    assert.equal(a, null); assert.equal(b, null); assert.equal(n, 1);
    assert.equal(timers[0].ms, 30_000);
    timers[0].f(); await new Promise((r) => setTimeout(r, 0));
    assert.equal(n, 2); assert.equal(timers[1].ms, 60_000);
    fail = false;
    timers[1].f(); await new Promise((r) => setTimeout(r, 0));
    assert.equal(n, 3);
    assert.ok(wg.get(hikeId)?.edges.length);
  } finally { console.warn = origWarn; }
});

test('walkGraph: retry is dropped once the hike is no longer active; on-demand ensure still works', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'X' });
  repo.setRoute(hikeId, route, 4000);
  repo.setHikeStatus(hikeId, 'active');
  const timers = [];
  let n = 0, fail = true;
  const wg = createWalkGraph({ repo, setTimer: (f, ms) => timers.push({ f, ms }),
    fetchOverpass: async () => { n++; if (fail) throw new Error('down'); return overpass; } });
  assert.equal(await wg.ensure(hikeId), null);
  repo.setHikeStatus(hikeId, 'finished');
  timers[0].f(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(n, 1, 'no fetch for an inactive hike');
  assert.equal(timers.length, 1, 'no new retry scheduled');
  fail = false;
  assert.ok((await wg.ensure(hikeId))?.edges.length, 'on-demand ensure fetches again');
  assert.equal(n, 2);
});
