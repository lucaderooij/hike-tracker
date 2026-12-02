import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { signToken, verifyToken, generateTeamCode, parseCookies, tokenFromRequest } from '../server/auth.js';

const SECRET = 'geheim';

test('signToken/verifyToken roundtrip includes iat', () => {
  const t = signToken({ role: 'leiding', name: 'Anna' }, SECRET);
  const p = verifyToken(t, SECRET);
  assert.equal(p.role, 'leiding');
  assert.equal(p.name, 'Anna');
  assert.equal(typeof p.iat, 'number');
});

test('tampered or malformed token -> null', () => {
  const t = signToken({ role: 'team', teamId: 1, hikeId: 1 }, SECRET);
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ role: 'leiding', name: 'x', iat: 1 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${sig}`, SECRET), null);
  assert.equal(verifyToken(`${body}.${sig.slice(0, -2)}xx`, SECRET), null);
  assert.equal(verifyToken(t, 'ander'), null);
  for (const bad of [undefined, null, '', 'abc', 'a.b.c', '.', `${body}.`, 42]) assert.equal(verifyToken(bad, SECRET), null);
});

test('generateTeamCode: 6 chars, no 0/O/1/I', () => {
  for (let i = 0; i < 500; i++) assert.match(generateTeamCode(), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
});

test('parseCookies / tokenFromRequest', () => {
  assert.deepEqual(parseCookies('a=1; ht_token=xyz%3D'), { a: '1', ht_token: 'xyz=' });
  assert.deepEqual(parseCookies(undefined), {});
  assert.equal(tokenFromRequest({ headers: { authorization: 'Bearer abc' } }), 'abc');
  assert.equal(tokenFromRequest({ headers: { cookie: 'ht_token=def' } }), 'def');
  assert.equal(tokenFromRequest({ headers: {} }), null);
});

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'Leiding123', TOKEN_SECRET: SECRET });
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const { httpServer, io } = createApp({ db, config });
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = (path, body) => fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try { await fn({ base, post, repo }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('team login: unknown 401, concept 403, active 200 + cookie, me works', () => withServer(async ({ base, post, repo }) => {
  const hikeId = repo.createHike({ name: 'Abcoude' });
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'ABC234' });
  let r = await post('/api/auth/team', { code: 'ZZZZZZ' });
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onbekende teamcode' });
  r = await post('/api/auth/team', {});
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onbekende teamcode' });
  r = await post('/api/auth/team', { code: 'ABC234' });
  assert.equal(r.status, 403); assert.deepEqual(await r.json(), { error: 'Deze hike is niet actief' });
  repo.setHikeStatus(hikeId, 'active');
  r = await post('/api/auth/team', { code: ' abc234 ' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.team, { id: teamId, name: 'Rood', color: 'rood' });
  assert.deepEqual(j.hike, { id: hikeId, name: 'Abcoude' });
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /ht_token=/); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i);
  assert.doesNotMatch(cookie, /Secure/);
  const me = await fetch(base + '/api/auth/me', { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(me.status, 200);
  const u = await me.json();
  assert.equal(u.role, 'team'); assert.equal(u.teamId, teamId); assert.equal(u.hikeId, hikeId);
}));

test('leiding login: wrong code 401, missing name 400, ok 200', () => withServer(async ({ base, post }) => {
  let r = await post('/api/auth/leiding', { code: 'fout', name: 'Anna' });
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onjuiste leidingcode' });
  r = await post('/api/auth/leiding', { code: 'Leiding123' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Naam is verplicht' });
  r = await post('/api/auth/leiding', { code: 'Leiding123', name: '   ' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Naam is verplicht' });
  r = await post('/api/auth/leiding', { code: 'Leiding123', name: 'x'.repeat(41) });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Naam is verplicht' });
  r = await fetch(base + '/api/auth/leiding', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ code: 'Leiding123', name: ' Anna ' }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.name, 'Anna');
  assert.match(r.headers.get('set-cookie'), /Secure/);
  const me = await fetch(base + '/api/auth/me', { headers: { authorization: `Bearer ${j.token}` } });
  const u = await me.json();
  assert.equal(u.role, 'leiding'); assert.equal(u.name, 'Anna');
}));

test('/api/auth/me without or with bad token -> 401 Niet ingelogd', () => withServer(async ({ base }) => {
  let r = await fetch(base + '/api/auth/me');
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Niet ingelogd' });
  r = await fetch(base + '/api/auth/me', { headers: { authorization: 'Bearer kapot.token' } });
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Niet ingelogd' });
}));

test('requireRole: wrong role -> 403 Geen toegang', async () => {
  const { requireRole } = await import('../server/auth.js');
  const mw = requireRole('leiding');
  const token = signToken({ role: 'team', teamId: 1, hikeId: 1 }, SECRET);
  const req = { headers: { authorization: `Bearer ${token}` }, app: { locals: { deps: { config: { tokenSecret: SECRET } } } } };
  let status, body, nexted = false;
  const res = { status(s) { status = s; return this; }, json(b) { body = b; return this; } };
  mw(req, res, () => { nexted = true; });
  assert.equal(nexted, false); assert.equal(status, 403); assert.deepEqual(body, { error: 'Geen toegang' });
  const ok = requireRole('team', 'leiding');
  ok(req, res, () => { nexted = true; });
  assert.equal(nexted, true); assert.equal(req.user.teamId, 1);
});
