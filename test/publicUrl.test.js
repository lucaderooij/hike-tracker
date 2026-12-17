// Vast publiek adres (PUBLIC_URL) voor alle QR-codes, ongeacht via welk adres Beheer geopend is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { request } from 'node:http';

const BASE = { LEIDING_CODE: 'L', TOKEN_SECRET: 's' };

test('loadConfig: PUBLIC_URL is optioneel, wordt een origin zonder slash en weigert ongeldige waarden', () => {
  assert.equal(loadConfig(BASE).publicUrl, null);
  assert.equal(loadConfig({ ...BASE, PUBLIC_URL: '' }).publicUrl, null);
  assert.equal(loadConfig({ ...BASE, PUBLIC_URL: 'https://hike.l9j.nl' }).publicUrl, 'https://hike.l9j.nl');
  assert.equal(loadConfig({ ...BASE, PUBLIC_URL: 'https://hike.l9j.nl/' }).publicUrl, 'https://hike.l9j.nl');
  assert.equal(loadConfig({ ...BASE, PUBLIC_URL: 'http://localhost:3001' }).publicUrl, 'http://localhost:3001');
  for (const v of ['hike.l9j.nl', 'ftp://hike.l9j.nl', 'https://hike.l9j.nl/pad', 'https://hike.l9j.nl/?code=1', 'https://hike.l9j.nl/#x']) {
    assert.throws(() => loadConfig({ ...BASE, PUBLIC_URL: v }), /PUBLIC_URL/, v);
  }
});

async function withServer(env, fn) {
  const config = loadConfig({ ...BASE, ...env });
  const db = openDb(':memory:');
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}) });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const raw = (method, p, body, token, headers = {}) => fetch(base + p, { method, headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const req = async (...a) => { const r = await raw(...a); return { status: r.status, body: await r.json().catch(() => null) }; };
  // fetch negeert een eigen Host-header; node:http niet.
  const metHost = (p, token, headers) => new Promise((resolve, reject) => {
    request(base + p, { headers: { authorization: `Bearer ${token}`, ...headers } }, (res) => {
      let d = ''; res.setEncoding('utf8'); res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, text: d }));
    }).on('error', reject).end();
  });
  const urlUit = (svg) => new URL(/<title>([^<]*)<\/title>/.exec(svg)[1].replace(/&amp;/g, '&'));
  try { await fn({ raw, req, repo, urlUit, metHost }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('met PUBLIC_URL wijzen alle QR-codes naar dat adres, ook via localhost of een ander domein', () =>
  withServer({ PUBLIC_URL: 'https://hike.l9j.nl/' }, async ({ raw, req, repo, urlUit, metHost }) => {
    const hikeId = repo.createHike({ name: 'QR' });
    repo.setRoute(hikeId, [[52.2, 4.9], [52.21, 4.91]], 4000);
    const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
    const ta = (await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
    const anna = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
    const qr = { aan: true, wisselCode: { aan: true }, minLooptijd: { aan: false }, leidingScant: { aan: true } };
    assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr } }, anna)).status, 200);
    assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, anna)).status, 200);
    const anderHost = { host: 'homebound.duiker-fahrenheit.ts.net', 'x-forwarded-proto': 'https' };

    const team = urlUit((await metHost(`/api/teams/${teamId}/qr.svg`, anna, anderHost)).text);
    assert.equal(team.href, 'https://hike.l9j.nl/?code=AAAAAA');
    const start = urlUit(await (await raw('GET', `/api/hikes/${hikeId}/qr/start.svg`, undefined, anna)).text());
    assert.equal(start.origin + start.pathname, 'https://hike.l9j.nl/scan');
    const w = await metHost(`/api/hikes/${hikeId}/qr/wissel`, anna, anderHost);
    assert.equal(w.status, 200);
    const wissel = urlUit(JSON.parse(w.text).svg);
    assert.equal(wissel.origin + wissel.pathname, 'https://hike.l9j.nl/scan');
    // Eigen code alleen met lopende klok: eerst de start-QR scannen.
    assert.equal((await req('POST', '/api/scan', Object.fromEntries(start.searchParams), ta)).status, 200);
    const mijn = await raw('GET', '/api/scan/mijn-code.svg', undefined, ta);
    assert.equal(mijn.status, 200);
    const m = urlUit(await mijn.text());
    assert.equal(m.origin + m.pathname, 'https://hike.l9j.nl/scan');
  }));

test('zonder PUBLIC_URL blijft de QR-code het adres van het verzoek volgen', () =>
  withServer({}, async ({ req, repo, urlUit, metHost }) => {
    const hikeId = repo.createHike({ name: 'QR' });
    const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
    const anna = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
    const r = await metHost(`/api/teams/${teamId}/qr.svg`, anna, { host: 'hike.example.test', 'x-forwarded-proto': 'https' });
    assert.equal(urlUit(r.text).href, 'https://hike.example.test/?code=AAAAAA');
  }));
