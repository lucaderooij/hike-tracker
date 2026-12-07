// Ronde 6 Taak 5: postpauze via de API — QR-scan van een post, GPS via /api/locations, leiding, /api/patrol/status, realtime.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

const POST = { lat: 52.2872, lon: 4.9651 };

async function metServer(fn, { inst = { pauze: true }, start = true } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const sockets = [];
  try {
  const raw = (method, p, body, token) => fetch(base + p, { method, headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const req = async (method, p, body, token) => { const r = await raw(method, p, body, token); return { status: r.status, body: await r.json().catch(() => null) }; };
  const hikeId = repo.createHike({ name: 'Post' });
  repo.setRoute(hikeId, [[52.28, 4.96], [52.29, 4.97]], 2000);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...POST, routeDistanceM: 900 }]);
  const cp = repo.listCheckpoints(hikeId)[0];
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const anna = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  assert.equal((await req('PUT', `/api/checkpoints/${cp.id}/post`, { post: true, instellingen: inst }, anna)).status, 200);
  const tr = await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' });
  assert.equal(tr.status, 200, JSON.stringify(tr.body));
  const ta = tr.body.token;
  assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, anna)).status, 200);
  if (start) repo.insertClockEvent({ teamId, type: 'start', at: clock.t - 60_000, by: 'auto' });
  const svg = await (await raw('GET', `/api/hikes/${hikeId}/qr/post/${cp.id}.svg`, undefined, anna)).text();
  const code = Object.fromEntries(new URL(/<title>([^<]*)<\/title>/.exec(svg)[1].replace(/&amp;/g, '&')).searchParams);
  const sock = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    sockets.push(s); s.got = [];
    s.on('postPauze', (m) => s.got.push(m));
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
    await fn({ req, repo, clock, hikeId, cp, teamId, anna, ta, code, sock });
  } finally {
    for (const s of sockets) s.close();
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const scanPost = (req, code, token) => req('POST', '/api/scan', { h: Number(code.h), s: 'post', k: code.k, cp: Number(code.cp) }, token);

test('QR-scan van een post: eerste scan pauzeert, tweede beëindigt niet; status en realtime naar team en leiding', () => metServer(async ({ req, repo, clock, cp, teamId, anna, ta, code, sock }) => {
  const st = await sock(ta), sl = await sock(anna);
  const r = await scanPost(req, code, ta);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.resultaat, 'post_pauze'); assert.equal(r.body.klok.status, 'paused');
  assert.equal(repo.listClockEvents(teamId).at(-1).by, `post:${cp.id}`);
  clock.t += 60_000;
  const r2 = await scanPost(req, code, ta);
  assert.equal(r2.body.resultaat, 'post_al_pauze'); assert.equal(r2.body.klok.status, 'paused');
  const s = (await req('GET', '/api/patrol/status', undefined, ta)).body;
  assert.deepEqual(s.postPauze, { postNaam: 'Post 1', postLabel: '1', sinds: clock.t - 60_000, eindigtOm: null });
  await wacht(100);
  for (const x of [st, sl]) {
    assert.equal(x.got.length, 1);
    assert.deepEqual(Object.keys(x.got[0]).sort(), ['at', 'bevestigdOp', 'checkpointId', 'eindigtOm', 'postLabel', 'postNaam', 'reden', 'status', 'teamId']);
    assert.equal(x.got[0].status, 'aan'); assert.equal(x.got[0].reden, 'qr');
  }
}));

test('QR-scan van een post: leiding mag hem niet scannen, vervalste code 403, zonder login 401', () => metServer(async ({ req, code, anna }) => {
  assert.equal((await scanPost(req, code, anna)).status, 403);
  assert.equal((await scanPost(req, { ...code, k: 'x'.repeat(16) }, undefined)).status, 403);
  assert.equal((await scanPost(req, code, undefined)).status, 401);
}));

test('start.qr uit: scan telt als bezoek, klok loopt door', () => metServer(async ({ req, repo, hikeId, ta, code }) => {
  const r = await scanPost(req, code, ta);
  assert.equal(r.body.resultaat, 'post_bezocht'); assert.equal(r.body.klok.status, 'running');
  assert.deepEqual(repo.listPostBezoeken(hikeId).map((b) => `${b.soort}:${b.reden}`), ['aan:qr']);
}, { inst: { pauze: true, start: { qr: false } } }));

test('GPS via /api/locations pauzeert bij de post en hervat na weglopen', () => metServer(async ({ req, repo, clock, teamId, ta }) => {
  const t0 = clock.t;
  const fixes = Array.from({ length: 6 }, (_, i) => ({ ...POST, accuracy: 5, ts: t0 + i * 5000 }));
  clock.t = fixes.at(-1).ts;
  assert.equal((await req('POST', '/api/locations', { fixes }, ta)).status, 200);
  assert.equal((await req('GET', '/api/patrol/status', undefined, ta)).body.clock.status, 'paused');
  const weg = Array.from({ length: 20 }, (_, i) => ({ lat: POST.lat + 200 / 111_195, lon: POST.lon, accuracy: 5, ts: clock.t + 5000 + i * 5000 }));
  clock.t = weg.at(-1).ts;
  const r = await req('POST', '/api/locations', { fixes: weg }, ta);
  assert.equal(r.body.clock.status, 'running');
  assert.equal(repo.listClockEvents(teamId).at(-1).at, fixes.at(-1).ts);
  assert.equal((await req('GET', '/api/patrol/status', undefined, ta)).body.postPauze, null);
}));

test('leiding start en beëindigt de postpauze; patrouille mag dat niet; stoppen sluit hem netjes', () => metServer(async ({ req, repo, hikeId, cp, teamId, anna, ta }) => {
  assert.equal((await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, ta)).status, 403);
  const a = await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna);
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.clock.status, 'paused');
  assert.equal((await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna)).status, 409);
  const e = await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'einde' }, anna);
  assert.equal(e.status, 200); assert.equal(e.body.clock.status, 'running');
  await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna);
  const stop = await req('POST', `/api/teams/${teamId}/clock`, { action: 'stop' }, anna);
  assert.equal(stop.status, 200, JSON.stringify(stop.body));
  assert.deepEqual(repo.listPostBezoeken(hikeId).map((b) => `${b.soort}:${b.reden}`), ['aan:leiding', 'af:leiding', 'aan:leiding', 'af:klok']);
  assert.equal(repo.listClockEvents(teamId).at(-1).type, 'stop');
}));

test('postWaarschuwMin: 1–10 geheel, anders 400', () => metServer(async ({ req, hikeId, anna }) => {
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { postWaarschuwMin: 5 } }, anna)).status, 200);
  for (const v of [0, 11, 2.5]) assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { postWaarschuwMin: v } }, anna)).status, 400);
}));

test('fixronde 1: al op pauze → 409 met duidelijke tekst; post zonder pauze → 200 bezocht', () => metServer(async ({ req, cp, teamId, anna }) => {
  const r = await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna);
  assert.equal(r.status, 200); assert.equal(r.body.bezocht, true); assert.equal(r.body.gepauzeerd, false);
}, { inst: { pauze: false } }));

test('fixronde 1: tweede leidingstart → "Staat al op pauze bij deze post"; hike afronden sluit het bezoek met klok', () => metServer(async ({ req, repo, hikeId, cp, teamId, anna }) => {
  await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna);
  const r = await req('POST', `/api/teams/${teamId}/post-pauze`, { actie: 'start', checkpointId: cp.id }, anna);
  assert.equal(r.status, 409); assert.equal(r.body.error, 'Staat al op pauze bij deze post');
  assert.equal((await req('POST', `/api/hikes/${hikeId}/finish`, {}, anna)).status, 200);
  assert.deepEqual(repo.listPostBezoeken(hikeId).map((b) => `${b.soort}:${b.reden}`), ['aan:leiding', 'af:klok']);
}));

test('fixronde 1: postscan vóór de klokstart → bezoek, met de tekst dat de klok nog niet loopt', () => metServer(async ({ req, repo, teamId, ta, code }) => {
  const r = await scanPost(req, code, ta);
  assert.equal(r.status, 200);
  assert.equal(r.body.resultaat, 'post_niet_gestart'); assert.equal(r.body.tekst, 'Post 1 is gescand. Jullie klok is nog niet gestart.');
  assert.equal(repo.listClockEvents(teamId).length, 0);
}, { start: false }));

test('R7: late QR-scan ver van de post → post_bezocht met "klok loopt door", geen pauze', () => metServer(async ({ req, repo, clock, teamId, ta, code }) => {
  const f = { lat: POST.lat + 400 / 111_195, lon: POST.lon, accuracy: 5, ts: clock.t - 20_000 };
  assert.equal((await req('POST', '/api/locations', { fixes: [f] }, ta)).status, 200);
  const r = await scanPost(req, code, ta);
  assert.equal(r.body.resultaat, 'post_bezocht'); assert.equal(r.body.tekst, 'Post 1 is geregistreerd. Jullie klok loopt door.');
  assert.equal(r.body.klok.status, 'running');
  assert.equal(repo.listClockEvents(teamId).at(-1).type, 'start');
}));

test('eindreview I3: post-scan ver weg → scan met afstand + melding "afstand", emit naar leiding, logboek "op afstand"', () => metServer(async ({ req, repo, clock, hikeId, cp, teamId, anna, ta, code, sock }) => {
  const sl = await sock(anna); const scans = []; sl.on('scan', (m) => scans.push(m));
  const pos = { lat: POST.lat + 400 / 111_195, lon: POST.lon, accuracy: 5 };
  const r = await req('POST', '/api/scan', { h: Number(code.h), s: 'post', k: code.k, cp: Number(code.cp), ...pos }, ta);
  assert.equal(r.body.resultaat, 'post_bezocht');
  const sc = repo.listScans(hikeId).at(-1);
  assert.equal(sc.melding, 'afstand'); assert.ok(Math.abs(sc.afstandM - 400) <= 2, String(sc.afstandM));
  await wacht(100);
  assert.equal(scans.at(-1)?.melding, 'afstand');
  const o = (await req('GET', `/api/hikes/${hikeId}/posten/${cp.id}`, undefined, anna)).body;
  const aan = o.logboek.find((b) => b.soort === 'aan' && b.teamId === teamId);
  assert.ok(Math.abs(aan.opAfstandM - 400) <= 2, JSON.stringify(o.logboek));
}));

test('eindreview I3: post-scan vlakbij → geen melding, afstand wel bewaard; zonder fix en via laatste fix ver weg ook afstand', () => metServer(async ({ req, repo, clock, hikeId, ta, code }) => {
  const r = await req('POST', '/api/scan', { h: Number(code.h), s: 'post', k: code.k, cp: Number(code.cp), lat: POST.lat + 10 / 111_195, lon: POST.lon, accuracy: 5 }, ta);
  assert.equal(r.body.resultaat, 'post_pauze');
  const sc = repo.listScans(hikeId).at(-1);
  assert.equal(sc.melding, null); assert.equal(sc.afstandM, 10);
}));

test('eindreview I3: ver weg via de laatste GPS-fix (scan zonder positie) → melding afstand', () => metServer(async ({ req, repo, clock, hikeId, ta, code }) => {
  const f = { lat: POST.lat + 400 / 111_195, lon: POST.lon, accuracy: 5, ts: clock.t - 20_000 };
  assert.equal((await req('POST', '/api/locations', { fixes: [f] }, ta)).status, 200);
  await scanPost(req, code, ta);
  const sc = repo.listScans(hikeId).at(-1);
  assert.equal(sc.melding, 'afstand'); assert.ok(sc.afstandM >= 398);
}));

test('eindreview M-b: negatieve nauwkeurigheid telt niet als positie', () => metServer(async ({ req, repo, hikeId, ta, code }) => {
  const r = await req('POST', '/api/scan', { h: Number(code.h), s: 'post', k: code.k, cp: Number(code.cp), lat: POST.lat + 400 / 111_195, lon: POST.lon, accuracy: -5 }, ta);
  assert.equal(r.body.resultaat, 'post_pauze');
  const sc = repo.listScans(hikeId).at(-1);
  assert.equal(sc.accuracy, null); assert.equal(sc.afstandM, null);
}));
