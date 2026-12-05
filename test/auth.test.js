import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { signToken, verifyToken, generateTeamCode, parseCookies, tokenFromRequest, codeFingerprint } from '../server/auth.js';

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

const P = { name: 'Piet', phone: '06 11111111' };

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

test('team login: unknown 401, concept 200 (aanmelden, wachten), active 200 + cookie, me works', () => withServer(async ({ base, post, repo }) => {
  const hikeId = repo.createHike({ name: 'Abcoude' });
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'ABC234' });
  let r = await post('/api/auth/team', { code: 'ZZZZZZ' });
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onbekende teamcode' });
  r = await post('/api/auth/team', {});
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onbekende teamcode' });
  // Ronde 2 Taak 9: aanmelden bij een concept-hike mag (claimt het team); /me zegt dan "wachten".
  r = await post('/api/auth/team', { code: 'ABC234', ...P });
  assert.equal(r.status, 200);
  assert.ok(repo.getTeam(teamId).claimedAt != null);
  const wacht = await fetch(base + '/api/auth/me', { headers: { cookie: r.headers.get('set-cookie').split(';')[0] } });
  assert.equal(wacht.status, 403); assert.deepEqual(await wacht.json(), { error: 'De hike is nog niet begonnen.', wachten: true,
    team: { id: teamId, name: 'Rood', color: 'rood' }, hike: { name: 'Abcoude' } });
  repo.setHikeStatus(hikeId, 'active');
  r = await post('/api/auth/team', { code: ' abc234 ', ...P });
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
  let r = await post('/api/auth/leiding', { code: 'fout', name: 'Anna', phone: P.phone });
  assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: 'Onjuiste leidingcode' });
  r = await post('/api/auth/leiding', { code: 'Leiding123', phone: P.phone });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul je naam in' });
  r = await post('/api/auth/leiding', { code: 'Leiding123', name: '   ', phone: P.phone });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul je naam in' });
  r = await post('/api/auth/leiding', { code: 'Leiding123', name: 'x'.repeat(61), phone: P.phone });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul je naam in' });
  r = await fetch(base + '/api/auth/leiding', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ code: 'Leiding123', name: ' Anna ', phone: '+31 6 2222 2222' }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.name, 'Anna');
  assert.match(r.headers.get('set-cookie'), /Secure/);
  const me = await fetch(base + '/api/auth/me', { headers: { authorization: `Bearer ${j.token}` } });
  const u = await me.json();
  assert.equal(u.role, 'leiding'); assert.equal(u.name, 'Anna');
  assert.deepEqual(u.contact, { name: 'Anna', phone: '+31622222222' });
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

// ---- Uitbreiding Taak 8: naam + telefoon ----
async function activeTeam(repo, code = 'ABC234') {
  const hikeId = repo.createHike({ name: 'Abcoude' });
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code });
  repo.setHikeStatus(hikeId, 'active');
  return { hikeId, teamId };
}
const bearer = (token) => ({ authorization: `Bearer ${token}` });

test('team login: naam en geldig telefoonnummer verplicht; contacten nieuwste eerst', () => withServer(async ({ base, post, repo }) => {
  const { teamId } = await activeTeam(repo);
  let r = await post('/api/auth/team', { code: 'ABC234', name: 'Piet' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul een geldig telefoonnummer in' });
  r = await post('/api/auth/team', { code: 'ABC234', name: 'Piet', phone: '123' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul een geldig telefoonnummer in' });
  r = await post('/api/auth/team', { code: 'ABC234', name: ' ', phone: P.phone });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul je naam in' });
  r = await post('/api/auth/team', { code: 'ZZZZZZ', name: 'Piet', phone: '123' });
  assert.equal(r.status, 401);
  assert.deepEqual(repo.contactsForTeam(teamId), []);
  r = await post('/api/auth/team', { code: 'ABC234', name: ' Piet ', phone: '06 11111111' });
  assert.equal(r.status, 200);
  const me = await (await fetch(base + '/api/auth/me', { headers: bearer((await r.json()).token) })).json();
  assert.deepEqual(me.contact, { name: 'Piet', phone: '+31611111111' });
  await new Promise((res) => setTimeout(res, 5));
  r = await post('/api/auth/team', { code: 'ABC234', name: 'Klaas', phone: '+31 6 2222 2222' });
  assert.equal(r.status, 200);
  assert.deepEqual(repo.contactsForTeam(teamId).map(({ name, phone }) => ({ name, phone })),
    [{ name: 'Klaas', phone: '+31622222222' }, { name: 'Piet', phone: '+31611111111' }]);
  // zelfde persoon opnieuw: geen dubbele rij
  r = await post('/api/auth/team', { code: 'ABC234', name: 'Piet', phone: '0031611111111' });
  assert.equal(repo.contactsForTeam(teamId).length, 2);
}));

test('leidingcontact: hike_id = actieve hike, contactForLeiding geeft het nieuwste', () => withServer(async ({ post, repo }) => {
  let r = await post('/api/auth/leiding', { code: 'Leiding123', name: 'Anna', phone: '0612345678' });
  assert.equal(r.status, 200);
  r = await post('/api/auth/leiding', { code: 'Leiding123', name: 'Anna', phone: 'abc' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul een geldig telefoonnummer in' });
  assert.deepEqual(repo.contactForLeiding('Anna'), { name: 'Anna', phone: '+31612345678' });
}));

test('oud token zonder contact blijft geldig; POST /api/auth/contact vult aan met nieuw token', () => withServer(async ({ base, repo }) => {
  const { hikeId, teamId } = await activeTeam(repo);
  const old = signToken({ role: 'team', teamId, hikeId, cf: codeFingerprint('ABC234', SECRET) }, SECRET);
  const call = (method, path, token, body) => fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...bearer(token) }, body: body && JSON.stringify(body) });
  let r = await call('POST', '/api/locations', old, { fixes: [] });
  assert.equal(r.status, 200);
  r = await call('GET', '/api/auth/me', old);
  assert.equal(r.status, 200); assert.equal((await r.json()).contact, null);
  r = await call('POST', '/api/auth/contact', old, { name: 'Piet', phone: '123' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'Vul een geldig telefoonnummer in' });
  r = await call('POST', '/api/auth/contact', undefined, P);
  assert.equal(r.status, 401);
  r = await call('POST', '/api/auth/contact', old, P);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /ht_token=/);
  const { token, contact } = await r.json();
  assert.deepEqual(contact, { name: 'Piet', phone: '+31611111111' });
  assert.deepEqual(repo.contactsForTeam(teamId).map((c) => c.name), ['Piet']);
  r = await call('GET', '/api/auth/me', token);
  const me = await r.json();
  assert.equal(me.role, 'team'); assert.equal(me.teamId, teamId); assert.deepEqual(me.contact, contact);
  assert.equal((await call('POST', '/api/locations', token, { fixes: [] })).status, 200);
  // oud leidingtoken (zonder telefoon)
  const oldL = signToken({ role: 'leiding', name: 'Anna' }, SECRET);
  assert.equal((await (await call('GET', '/api/auth/me', oldL)).json()).contact, null);
  r = await call('POST', '/api/auth/contact', oldL, { name: 'Anna B', phone: '0622222222' });
  assert.equal(r.status, 200);
  const meL = await (await call('GET', '/api/auth/me', (await r.json()).token)).json();
  assert.equal(meL.name, 'Anna'); assert.deepEqual(meL.contact, { name: 'Anna B', phone: '+31622222222' });
  assert.deepEqual(repo.contactForLeiding('Anna'), { name: 'Anna B', phone: '+31622222222' });
}));

test('POST /api/auth/contact negeert teamId/role uit de body', () => withServer(async ({ base, post, repo }) => {
  const { hikeId, teamId } = await activeTeam(repo);
  const other = repo.createTeam({ hikeId, name: 'Blauw', color: 'blauw', code: 'DEF567' });
  const { token } = await (await post('/api/auth/team', { code: 'ABC234', ...P })).json();
  const r = await fetch(base + '/api/auth/contact', { method: 'POST', headers: { 'content-type': 'application/json', ...bearer(token) },
    body: JSON.stringify({ name: 'Kees', phone: '0633333333', teamId: other, role: 'leiding' }) });
  assert.equal(r.status, 200);
  assert.deepEqual(repo.contactsForTeam(teamId).map((c) => c.name), ['Kees', 'Piet']);
  assert.deepEqual(repo.contactsForTeam(other), []);
  assert.equal(repo.contactForLeiding('Kees'), null);
  const me = await (await fetch(base + '/api/auth/me', { headers: bearer((await r.json()).token) })).json();
  assert.equal(me.role, 'team'); assert.equal(me.teamId, teamId);
}));
