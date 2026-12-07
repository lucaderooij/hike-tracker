// Ronde 6 Taak 3: PUT /api/checkpoints/:id/post en de QR-code per post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

async function metServer(fn) {
  const db = openDb(':memory:');
  const { app, httpServer, io } = createApp({ db, config: loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' }), now: () => 1000 });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const req = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json, text };
  };
  const h = repo.createHike({ name: 'H' });
  const cp = repo.addCheckpoint(h, { seq: 0, lat: 52, lon: 4.9 });
  const cp2 = repo.addCheckpoint(h, { seq: 1, lat: 52.001, lon: 4.9 });
  db.prepare("INSERT INTO teams (id, hike_id, name, color, code) VALUES (5, ?, 'T', 'rood', 'AAAAAA')").run(h);
  const leiding = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  try { await fn({ req, repo, db, h, cp, cp2, leiding }); } finally { io.close(); await new Promise((r) => httpServer.close(() => r())); }
}

test('leiding zet een post aan en uit; checkpoint-JSON krijgt post en postInstellingen', () => metServer(async ({ req, h, cp, leiding }) => {
  const r = await req('PUT', `/api/checkpoints/${cp}/post`, { post: true, instellingen: { naam: 'Knopen', verplicht: true, start: { qr: false, leiding: false } } }, leiding);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.waarschuwing, 'Bij een verplichte post kan de patrouille alleen via GPS bezocht worden. Zet de QR-code of de postleiding aan.');
  const d = (await req('GET', `/api/hikes/${h}`, undefined, leiding)).body;
  const c = d.checkpoints.find((x) => x.id === cp);
  assert.equal(c.post, true); assert.equal(c.postInstellingen.naam, 'Knopen'); assert.equal(c.postInstellingen.verplicht, true);
  assert.equal(d.checkpoints.find((x) => x.id !== cp).post, false);
  const ongeldig = await req('PUT', `/api/checkpoints/${cp}/post`, { post: true, instellingen: { straalM: 5 } }, leiding);
  assert.equal(ongeldig.status, 400); assert.match(ongeldig.body.error, /10/);
  const uit = await req('PUT', `/api/checkpoints/${cp}/post`, { post: false }, leiding);
  assert.equal(uit.status, 200);
  const c2 = (await req('GET', `/api/hikes/${h}`, undefined, leiding)).body.checkpoints.find((x) => x.id === cp);
  assert.equal(c2.post, false);
  assert.equal(c2.postInstellingen.naam, 'Knopen', 'instellingen blijven bewaard als de post uit gaat');
}));

test('hike kopiëren neemt de post mee', () => metServer(async ({ req, repo, h, cp, leiding }) => {
  await req('PUT', `/api/checkpoints/${cp}/post`, { post: true, instellingen: { naam: 'Vuur' } }, leiding);
  const r = await req('POST', '/api/hikes', { name: 'Kopie', copyFrom: h }, leiding);
  assert.equal(r.status, 200, r.text);
  const c = repo.listCheckpoints(r.body.id)[0];
  assert.equal(c.post, true); assert.equal(c.postInstellingen.naam, 'Vuur');
}));

test('een patrouille krijgt 403', () => metServer(async ({ req, cp }) => {
  const team = (await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  assert.equal((await req('PUT', `/api/checkpoints/${cp}/post`, { post: true }, team)).status, 403);
}));

test('alleen bij een hike die nog niet is afgerond; actieve hike mag wel', () => metServer(async ({ req, db, h, cp, leiding }) => {
  db.prepare("UPDATE hikes SET status = 'active' WHERE id = ?").run(h);
  assert.equal((await req('PUT', `/api/checkpoints/${cp}/post`, { post: true }, leiding)).status, 200);
  db.prepare("UPDATE hikes SET status = 'finished' WHERE id = ?").run(h);
  const r = await req('PUT', `/api/checkpoints/${cp}/post`, { post: false }, leiding);
  assert.equal(r.status, 409); assert.equal(r.body.error, 'Deze hike is afgerond en kan niet meer worden gewijzigd.');
}));

test('verplaatsen houdt de postinstellingen', () => metServer(async ({ req, repo, cp, leiding }) => {
  await req('PUT', `/api/checkpoints/${cp}/post`, { post: true, instellingen: { naam: 'Vuur' } }, leiding);
  repo.updateCheckpoint(cp, { lat: 52.0001, lon: 4.9 });
  const c = repo.getCheckpoint(cp);
  assert.equal(c.post, true); assert.equal(c.postInstellingen.naam, 'Vuur');
}));

test('QR-code per post: alleen voor een post van deze hike', () => metServer(async ({ req, h, cp, cp2, leiding }) => {
  assert.equal((await req('GET', `/api/hikes/${h}/qr/post/${cp}.svg`, undefined, leiding)).status, 404, 'nog geen post');
  await req('PUT', `/api/checkpoints/${cp}/post`, { post: true }, leiding);
  const r = await req('GET', `/api/hikes/${h}/qr/post/${cp}.svg`, undefined, leiding);
  assert.equal(r.status, 200); assert.match(r.text, /<svg/);
  assert.equal((await req('GET', `/api/hikes/${h}/qr/post/${cp2}.svg`, undefined, leiding)).status, 404);
  assert.equal((await req('GET', `/api/hikes/${h + 1}/qr/post/${cp}.svg`, undefined, leiding)).status, 404);
}));
