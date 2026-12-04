import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

// Uitbreiding Taak 11: patrouillekaart — alleen eigen spoor, nooit dat van andere teams.
async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}) });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = async (p, body, token) => {
    const r = await fetch(base + p, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const get = async (p, token) => {
    const r = await fetch(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: await r.json() };
  };
  const hikeId = repo.createHike({ name: 'T' });
  repo.setRoute(hikeId, [[52.3, 4.95], [52.31, 4.95]], 1112);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, lat: 52.305, lon: 4.95, routeDistanceM: 556 }]);
  repo.setHikeStatus(hikeId, 'active');
  const a = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const b = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const tokA = (await post('/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  const tokB = (await post('/api/auth/team', { code: 'BBBBBB', name: 'Kees', phone: '0622222222' })).body.token;
  const lei = (await post('/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  try { await fn({ base, repo, post, get, hikeId, a, b, tokA, tokB, lei }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('patrol track: alleen eigen nauwkeurige fixes, oudste eerst', () => withServer(async ({ repo, get, hikeId, a, b, tokA }) => {
  repo.insertFixes([
    { hikeId, teamId: a, lat: 52.301, lon: 4.95, accuracy: 5, ts: 2000 },
    { hikeId, teamId: a, lat: 52.300, lon: 4.95, accuracy: 5, ts: 1000 },
    { hikeId, teamId: a, lat: 52.302, lon: 4.95, accuracy: 80, ts: 3000 },
    { hikeId, teamId: b, lat: 52.399, lon: 4.99, accuracy: 5, ts: 1500 },
  ]);
  const r = await get('/api/patrol/track', tokA);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.fixes, [[52.3, 4.95, 1000], [52.301, 4.95, 2000]]);
  assert.ok(!JSON.stringify(r.body).includes('52.399'));
}));

test('patrol track: leiding 403, geen token 401, afgeronde hike 403', () => withServer(async ({ repo, get, hikeId, tokA, lei }) => {
  assert.equal((await get('/api/patrol/track', lei)).status, 403);
  assert.equal((await get('/api/patrol/track')).status, 401);
  repo.setHikeStatus(hikeId, 'finished');
  assert.equal((await get('/api/patrol/track', tokA)).status, 403);
}));

test('team-socket ontvangt geen location/progress terwijl andere teams lopen', () => withServer(async ({ base, post, tokA, tokB, lei }) => {
  const conn = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const sa = await conn(tokA), sl = await conn(lei);
  const got = { a: [], l: [] };
  sa.onAny((n) => got.a.push(n)); sl.onAny((n) => got.l.push(n));
  try {
    sa.emit('join', { hikeId: 1 }); // poging om de leidingroom in te gaan
    const t0 = Date.now() - 400_000;
    const fixes = Array.from({ length: 11 }, (_, i) => ({ lat: 52.3 + i * 0.001, lon: 4.95, accuracy: 5, ts: t0 + i * 30_000 }));
    assert.equal((await post('/api/locations', { fixes }, tokB)).status, 200);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(got.l.includes('location'), 'leiding krijgt location (controle dat er events waren)');
    assert.ok(got.l.includes('progress'), 'leiding krijgt progress');
    assert.ok(!got.a.includes('location') && !got.a.includes('progress'), got.a.join(','));
  } finally { sa.close(); sl.close(); }
}));
