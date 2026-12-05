// Ronde 2 Taak 13: gedeelde opzet voor de chattests (twee/drie leiding, patrouilles A en B, C niet geclaimd → uitgezet).
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { openDb } from '../../server/db/index.js';
import { createRepo } from '../../server/db/repo.js';

export async function withChatHike(fn, { activate = true } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const req = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const hikeId = repo.createHike({ name: 'Chat' });
  repo.setRoute(hikeId, [[52.2, 4.9], [52.21, 4.91]], 1500);
  const teamA = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const teamB = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const teamC = repo.createTeam({ hikeId, name: 'Blauw', color: 'blauw', code: 'CCCCCC' });
  const ta = (await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  const tb = (await req('POST', '/api/auth/team', { code: 'BBBBBB', name: 'Kees', phone: '0622222222' })).body.token;
  if (activate) {
    // Leiding logt pas na activeren in: hun contact hoort dan bij deze hike.
    const tmp = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Tijdelijk', phone: '0600000000' })).body.token;
    assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, tmp)).status, 200);
  }
  const login = async (name, phone) => (await req('POST', '/api/auth/leiding', { code: 'L', name, phone })).body.token;
  const anna = await login('Anna', '0612345678');
  const bert = await login('Bert', '0687654321');
  const carl = await login('Carl', '0611223344');
  const cid = (token) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).cid;
  const sockets = [];
  const sock = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    sockets.push(s);
    const got = [];
    s.on('bericht', (m) => got.push(m));
    s.got = got;
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  const send = (token, aan, tekst = 'Hallo') => req('POST', `/api/hikes/${hikeId}/messages`, { aan, tekst }, token);
  const leidingList = async (token) => (await req('GET', `/api/hikes/${hikeId}/messages`, undefined, token)).body;
  const patrolList = async (token) => (await req('GET', '/api/patrol/messages', undefined, token)).body;
  const settle = () => new Promise((r) => setTimeout(r, 80));
  try {
    await fn({ req, repo, db, clock, hikeId, teamA, teamB, teamC, ta, tb, anna, bert, carl, cid, sock, send, leidingList, patrolList, settle });
  } finally {
    for (const s of sockets) s.close();
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
