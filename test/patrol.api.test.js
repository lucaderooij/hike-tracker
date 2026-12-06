import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { TRACK_MAX_POINTS } from '../server/routes/locations.js';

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
  const sa = await conn(tokA), sb = await conn(tokB), sl = await conn(lei);
  const got = { a: [], b: [], l: [] };
  sa.onAny((n) => got.a.push(n)); sb.onAny((n) => got.b.push(n)); sl.onAny((n) => got.l.push(n));
  try {
    sa.emit('join', { hikeId: 1 }); // poging om de leidingroom in te gaan
    const t0 = Date.now() - 400_000;
    const fixes = Array.from({ length: 11 }, (_, i) => ({ lat: 52.3 + i * 0.001, lon: 4.95, accuracy: 5, ts: t0 + i * 30_000 }));
    assert.equal((await post('/api/locations', { fixes }, tokB)).status, 200);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(got.l.includes('location'), 'leiding krijgt location (controle dat er events waren)');
    assert.ok(got.l.includes('progress'), 'leiding krijgt progress');
    assert.ok(!got.a.includes('location') && !got.a.includes('progress'), got.a.join(','));
    // Uitbreiding Taak 14: gelopen afstand alleen naar de leiding, ook niet naar het eigen team.
    assert.ok(got.l.includes('distance'), 'leiding krijgt distance');
    assert.ok(!got.a.includes('distance') && !got.b.includes('distance'), [...got.a, ...got.b].join(','));
  } finally { sa.close(); sb.close(); sl.close(); }
}));

test('patrol track: begrensd op de nieuwste TRACK_MAX_POINTS fixes, oudste eerst', () => withServer(async ({ repo, get, hikeId, a, tokA }) => {
  const n = TRACK_MAX_POINTS + 1;
  repo.insertFixes(Array.from({ length: n }, (_, i) => ({ hikeId, teamId: a, lat: 52.3, lon: 4.95, accuracy: 5, ts: 1000 + i })));
  const r = await get('/api/patrol/track', tokA);
  assert.equal(r.body.fixes.length, TRACK_MAX_POINTS);
  assert.equal(r.body.fixes[0][2], 1001, 'oudste fix valt weg');
  assert.equal(r.body.fixes.at(-1)[2], 1000 + n - 1);
  assert.equal(r.body.maxAccuracyM, 50);
}));

// Uitbreiding Taak 12: routetechniek afgerond.
const techSetup = (repo, hikeId) => repo.replaceCheckpoints(hikeId, [0, 1, 2, 3, 4].map((seq) => ({
  seq, lat: 52.301 + seq * 0.001, lon: 4.95, routeDistanceM: 100 + seq * 100, techniqueLabel: seq === 3 ? 'Kompasroute' : null })));

test('patrol status: techniques leeg als de instelling uit staat, anders eigen markeringen', () => withServer(async ({ repo, get, hikeId, a, b, tokA, tokB }) => {
  techSetup(repo, hikeId);
  for (const [seq, at] of [[0, 1], [1, 2], [2, 3], [3, 4]]) repo.insertHit({ teamId: a, checkpointSeq: seq, at });
  repo.insertHit({ teamId: b, checkpointSeq: 3, at: 5 }); // van buiten de route binnen
  assert.deepEqual((await get('/api/patrol/status', tokA)).body.techniques, []);
  repo.updateHike(hikeId, { settings: { techniqueMarkers: true } });
  assert.deepEqual((await get('/api/patrol/status', tokA)).body.techniques,
    [{ seq: 3, label: 'Kompasroute', lat: 52.304, lon: 4.95, at: 4 }]);
  assert.deepEqual((await get('/api/patrol/status', tokB)).body.techniques, []);
}));

test('technique-event alleen naar het eigen team bij behalen (override hit op E)', () => withServer(async ({ base, repo, hikeId, a, b, tokA, tokB, lei }) => {
  techSetup(repo, hikeId);
  repo.updateHike(hikeId, { settings: { techniqueMarkers: true } });
  const conn = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const sa = await conn(tokA), sb = await conn(tokB);
  const got = { a: [], b: [] };
  sa.on('technique', (m) => got.a.push(m)); sb.on('technique', (m) => got.b.push(m));
  try {
    const put = (seq, status) => fetch(`${base}/api/teams/${a}/checkpoints/${seq}`, { method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${lei}` }, body: JSON.stringify({ status }) });
    assert.equal((await put(3, 'hit')).status, 200);
    assert.equal((await put(4, 'hit')).status, 200); // geen nieuwe markering → geen tweede event
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(got.a.length, 1);
    assert.equal(got.a[0].seq, 3); assert.equal(got.a[0].label, 'Kompasroute'); assert.equal(got.a[0].lat, 52.304);
    assert.equal(got.b.length, 0);
  } finally { sa.close(); sb.close(); }
}));

// Fix round: echte event-route via /api/locations (automatische hits).
async function walkAndCollect({ base, post, repo, hikeId, tokA, on }) {
  repo.replaceCheckpoints(hikeId, [0, 1, 2, 3, 4].map((seq) => ({
    seq, lat: 52.301 + seq * 0.001, lon: 4.95, routeDistanceM: 111.2 * (seq + 1), techniqueLabel: seq === 3 ? 'Kompasroute' : null })));
  repo.updateHike(hikeId, { settings: { techniqueMarkers: on } });
  const s = await new Promise((resolve, reject) => {
    const c = ioc(base, { auth: { token: tokA }, transports: ['websocket'], reconnection: false });
    c.on('connect', () => resolve(c)); c.on('connect_error', reject);
  });
  const got = [];
  s.on('technique', (m) => got.push(m));
  try {
    const t0 = Date.now() - 600_000;
    const fixes = Array.from({ length: 24 }, (_, i) => ({ lat: 52.3 + i * 0.0002, lon: 4.95, accuracy: 5, ts: t0 + i * 20_000 }));
    for (let i = 0; i < fixes.length; i += 4) assert.equal((await post('/api/locations', { fixes: fixes.slice(i, i + 4) }, tokA)).status, 200);
    await new Promise((r) => setTimeout(r, 200));
  } finally { s.close(); }
  return got;
}

test('automatische hits via /api/locations → technique-event naar het eigen team', () => withServer(async (ctx) => {
  const got = await walkAndCollect({ ...ctx, on: true });
  assert.deepEqual(ctx.repo.listHits(ctx.a).map((h) => h.checkpointSeq), [0, 1, 2, 3]);
  assert.equal(got.length, 1);
  assert.equal(got[0].seq, 3); assert.equal(got[0].label, 'Kompasroute');
}));

test('instelling uit → geen technique-event', () => withServer(async (ctx) => {
  const got = await walkAndCollect({ ...ctx, on: false });
  assert.ok(ctx.repo.listHits(ctx.a).some((h) => h.checkpointSeq === 3));
  assert.equal(got.length, 0);
}));

// Ronde 2 Taak 10: live kaart voor patrouilles als instelling (F12).
test('patrolMap: standaard aan; uit → track 403 en status meldt patrolMap false; ongeldige waarde 400', () => withServer(async ({ base, repo, get, hikeId, tokA, lei }) => {
  assert.equal(repo.getHike(hikeId).settings.patrolMap, true);
  assert.equal((await get('/api/patrol/status', tokA)).body.patrolMap, true);
  assert.equal((await get('/api/patrol/track', tokA)).status, 200);
  const patch = (settings) => fetch(`${base}/api/hikes/${hikeId}`, { method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${lei}` }, body: JSON.stringify({ settings }) });
  assert.equal((await patch({ patrolMap: 'nee' })).status, 400);
  assert.equal((await patch({ patrolMap: false })).status, 200);
  assert.equal((await get('/api/patrol/status', tokA)).body.patrolMap, false);
  assert.equal((await get('/api/patrol/track', tokA)).status, 403);
  assert.equal((await patch({ patrolMap: true })).status, 200);
  assert.equal((await get('/api/patrol/track', tokA)).status, 200);
}));

test('patrolMap: oude hike zonder sleutel telt als aan', () => withServer(async ({ get, hikeId, tokA, repo }) => {
  repo.updateHike(hikeId, { settings: { patrolMap: undefined } }); // JSON laat undefined weg
  assert.equal((await get('/api/patrol/status', tokA)).body.patrolMap, true);
  assert.equal((await get('/api/patrol/track', tokA)).status, 200);
}));

test('patrolMap-event naar de team-rooms bij wijzigen, niet bij andere instellingen', () => withServer(async ({ base, hikeId, tokA, tokB, lei }) => {
  const conn = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const sa = await conn(tokA), sb = await conn(tokB);
  const got = [];
  sa.on('patrolMap', (m) => got.push(['a', m])); sb.on('patrolMap', (m) => got.push(['b', m]));
  const patch = (settings) => fetch(`${base}/api/hikes/${hikeId}`, { method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${lei}` }, body: JSON.stringify({ settings }) });
  try {
    await patch({ radiusM: 20 });
    await patch({ patrolMap: false });
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(got.sort(), [['a', { patrolMap: false }], ['b', { patrolMap: false }]]);
  } finally { sa.close(); sb.close(); }
}));

test('patrolMap-event: niet bij opslaan met dezelfde waarde, nooit naar leiding', () => withServer(async ({ base, hikeId, tokA, lei }) => {
  const conn = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const sa = await conn(tokA), sl = await conn(lei);
  const got = [];
  sa.on('patrolMap', (m) => got.push(['a', m])); sl.on('patrolMap', (m) => got.push(['leiding', m]));
  const patch = (settings) => fetch(`${base}/api/hikes/${hikeId}`, { method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${lei}` }, body: JSON.stringify({ settings }) });
  try {
    assert.equal((await patch({ patrolMap: true })).status, 200); // true → true, zoals beheer bij elke opslag
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(got, []);
    assert.equal((await patch({ patrolMap: false })).status, 200);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(got, [['a', { patrolMap: false }]]);
  } finally { sa.close(); sl.close(); }
}));

// Ronde 4 Taak 2 (H2, H12): telefoonvlaggen alleen in het geheugen, zichtbaar voor leiding.
test('telefoon: vlaggen van team en leiding gaan mee naar leiding, niet in fixes', () => withServer(async ({ base, repo, post, get, hikeId, a, tokA, lei }) => {
  const sl = await new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: lei }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const locs = [];
  sl.on('location', (l) => locs.push(l));
  try {
    const now = Date.now();
    assert.equal((await post('/api/locations', { fixes: [{ lat: 52.3, lon: 4.95, accuracy: 5, ts: now - 2000 }],
      telefoon: { batterijLaag: true, energieModus: false, gpsTraag: 'ja', geheim: 1 } }, tokA)).status, 200);
    assert.equal((await post('/api/locations', { fixes: [{ lat: 52.301, lon: 4.95, accuracy: 5, ts: now - 1000 }],
      telefoon: { gpsTraag: true } }, lei)).status, 200);
    assert.equal((await post('/api/locations', { fixes: [{ lat: 52.3001, lon: 4.95, accuracy: 5, ts: now - 1500 }] }, tokA)).status, 200);
    await new Promise((r) => setTimeout(r, 150));
    const team = locs.filter((l) => l.kind === 'team');
    const leid = locs.find((l) => l.kind === 'leiding');
    assert.equal(team[0].telefoon.batterijLaag, true);
    assert.equal(team[0].telefoon.gpsTraag, false); // alleen echte true telt
    assert.ok(!('geheim' in team[0].telefoon));
    assert.ok(team[0].telefoon.resterendMs > 299000 && team[0].telefoon.resterendMs <= 300000);
    assert.equal(team[1].telefoon.batterijLaag, true, 'zonder veld blijft de laatste stand staan');
    assert.equal(leid.telefoon.gpsTraag, true);
    const live = (await get(`/api/hikes/${hikeId}/live`, lei)).body;
    assert.equal(live.teams.find((t) => t.id === a).telefoon.batterijLaag, true);
    assert.equal(live.leiding.find((l) => l.name === 'Anna').telefoon.gpsTraag, true);
    const kolommen = repo.listFixes({ hikeId }).flatMap((f) => Object.keys(f));
    assert.ok(!kolommen.some((k) => /telefoon|batterij|traag|energie/i.test(k)));
  } finally { sl.close(); }
}));

test('telefoon: zonder vlaggen geen telefoonstand; ongeldig veld wordt genegeerd', () => withServer(async ({ post, get, hikeId, a, tokA, lei }) => {
  const now = Date.now();
  assert.equal((await post('/api/locations', { fixes: [{ lat: 52.3, lon: 4.95, accuracy: 5, ts: now - 2000 }] }, tokA)).status, 200);
  assert.equal((await post('/api/locations', { fixes: [{ lat: 52.3, lon: 4.95, accuracy: 5, ts: now - 1000 }], telefoon: 'kapot' }, tokA)).status, 200);
  assert.equal((await post('/api/locations', { fixes: [], telefoon: { batterijLaag: false, energieModus: false, gpsTraag: false } }, tokA)).status, 200);
  const live = (await get(`/api/hikes/${hikeId}/live`, lei)).body;
  assert.equal(live.teams.find((t) => t.id === a).telefoon, null);
}));
