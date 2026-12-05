// Ronde 2 Taak 13 (K8): privacy van chatberichten (API én socket) en wissen bij archiveren.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withChatHike } from './helpers/chatHike.js';
import { openDb, migrate } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { wisPersoonsgegevensAfgerond } from '../server/db/privacy.js';

test('privacy: bericht aan patrouille A komt niet bij patrouille B (API en socket)', () =>
  withChatHike(async ({ sock, send, anna, bert, ta, tb, teamA, patrolList, leidingList, settle }) => {
    const [sa, sb, sbert] = await Promise.all([sock(ta), sock(tb), sock(bert)]);
    const r = await send(anna, { soort: 'patrouille', id: teamA }, 'Alleen voor Rood');
    assert.equal(r.status, 200);
    await settle();
    assert.deepEqual(sa.got.map((m) => m.tekst), ['Alleen voor Rood']);
    assert.equal(sb.got.length, 0);
    assert.equal(sbert.got.length, 0, 'andere leiding krijgt een bericht aan een patrouille niet');
    assert.deepEqual((await patrolList(ta)).berichten.map((m) => m.tekst), ['Alleen voor Rood']);
    assert.deepEqual((await patrolList(tb)).berichten, []);
    assert.deepEqual((await leidingList(bert)).berichten, []);
  }));

test('privacy: bericht aan "alle leiding" komt bij geen enkele patrouille', () =>
  withChatHike(async ({ sock, send, anna, bert, carl, ta, tb, patrolList, leidingList, settle }) => {
    const [sa, sb, sbert, scarl] = await Promise.all([sock(ta), sock(tb), sock(bert), sock(carl)]);
    assert.equal((await send(anna, { soort: 'alle-leiding' }, 'Leidingoverleg')).status, 200);
    await settle();
    assert.equal(sa.got.length + sb.got.length, 0);
    assert.equal(sbert.got.length, 1); assert.equal(scarl.got.length, 1);
    assert.deepEqual((await patrolList(ta)).berichten, []);
    assert.deepEqual((await patrolList(tb)).berichten, []);
    assert.equal((await leidingList(bert)).berichten.length, 1);
  }));

test('privacy: bericht aan één leiding alleen bij die leiding en de afzender', () =>
  withChatHike(async ({ sock, send, anna, bert, carl, cid, ta, tb, patrolList, leidingList, settle }) => {
    const [sanna, sbert, scarl, sa, sb] = await Promise.all([sock(anna), sock(bert), sock(carl), sock(ta), sock(tb)]);
    assert.equal((await send(anna, { soort: 'leiding', id: cid(bert) }, 'Alleen Bert')).status, 200);
    await settle();
    assert.equal(sbert.got.length, 1); assert.equal(sanna.got.length, 1);
    assert.equal(scarl.got.length + sa.got.length + sb.got.length, 0);
    assert.equal((await leidingList(bert)).berichten.length, 1);
    assert.equal((await leidingList(anna)).berichten.length, 1);
    assert.deepEqual((await leidingList(carl)).berichten, []);
    assert.deepEqual((await patrolList(ta)).berichten, []);
    assert.deepEqual((await patrolList(tb)).berichten, []);
  }));

test('"iedereen" en "alle patrouilles": alleen aangezette patrouilles van deze hike', () =>
  withChatHike(async ({ sock, send, anna, carl, ta, tb, settle }) => {
    const [sa, sb, scarl] = await Promise.all([sock(ta), sock(tb), sock(carl)]);
    await send(anna, { soort: 'alle-patrouilles' }, 'P');
    await send(anna, { soort: 'iedereen' }, 'I');
    await settle();
    assert.deepEqual(sa.got.map((m) => m.tekst), ['P', 'I']);
    assert.deepEqual(sb.got.map((m) => m.tekst), ['P', 'I']);
    assert.deepEqual(scarl.got.map((m) => m.tekst), ['I']);
  }));

test('archiveren: afronden wist de berichten; sturen daarna 409', () =>
  withChatHike(async ({ req, send, anna, hikeId, db, teamA }) => {
    await send(anna, { soort: 'iedereen' }, 'Weg ermee');
    await send(anna, { soort: 'patrouille', id: teamA }, 'Ook weg');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages WHERE hike_id = ?').get(hikeId).n, 2);
    assert.equal((await req('POST', `/api/hikes/${hikeId}/finish`, {}, anna)).status, 200);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
    const r = await send(anna, { soort: 'iedereen' }, 'Te laat');
    assert.equal(r.status, 409);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
  }));

test('opstartmigratie: berichten van al afgeronde hikes worden gewist, van lopende niet (idempotent)', () => {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const klaar = repo.createHike({ name: 'Klaar' });
  const loopt = repo.createHike({ name: 'Loopt' });
  for (const h of [klaar, loopt]) {
    db.prepare(`INSERT INTO messages (hike_id, van_naam, van_contact_id, aan_soort, aan_id, aan_naam, tekst, at)
      VALUES (?, 'Anna', NULL, 'iedereen', NULL, NULL, 'x', 1)`).run(h);
  }
  db.prepare("UPDATE hikes SET status = 'finished' WHERE id = ?").run(klaar);
  wisPersoonsgegevensAfgerond(db);
  const n = (h) => db.prepare('SELECT COUNT(*) AS n FROM messages WHERE hike_id = ?').get(h).n;
  assert.equal(n(klaar), 0); assert.equal(n(loopt), 1);
  migrate(db); migrate(db);
  assert.equal(n(klaar), 0); assert.equal(n(loopt), 1);
});

test('hergebruikt contact-id na afronden: oud token krijgt niets van de nieuwe leiding (API, socket, /me)', () =>
  withChatHike(async ({ req, sock, cid, anna, carl, hikeId, repo, settle }) => {
    const oud = anna;
    assert.equal((await req('POST', `/api/hikes/${hikeId}/finish`, {}, carl)).status, 200); // wist alle leidingcontacten
    const h2 = repo.createHike({ name: 'Nieuw' });
    repo.setRoute(h2, [[52.2, 4.9], [52.21, 4.91]], 1500);
    repo.createTeam({ hikeId: h2, name: 'Rood', color: 'rood', code: 'ZZZZZZ' });
    const tmp = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Tmp', phone: '0600000001' })).body.token;
    const act = await req('POST', `/api/hikes/${h2}/activate`, {}, tmp);
    assert.equal(act.status, 200, JSON.stringify(act.body));
    // Nieuwe leidingen tot er één het oude contact-id van Anna krijgt.
    let dora = null;
    for (let i = 0; i < 10 && !dora; i++) {
      const t = (await req('POST', '/api/auth/leiding', { code: 'L', name: `Dora${i}`, phone: `06999999${String(i).padStart(2, '0')}` })).body.token;
      if (cid(t) === cid(oud)) dora = t;
    }
    assert.ok(dora, 'contact-id wordt hergebruikt');
    const sOud = await sock(oud);
    const r = await req('POST', `/api/hikes/${h2}/messages`, { aan: { soort: 'leiding', id: cid(dora) }, tekst: 'Privé voor Dora' }, tmp);
    assert.equal(r.status, 200);
    await settle();
    assert.equal(sOud.got.length, 0, 'oude socket niet in leiding:<id>');
    assert.deepEqual((await req('GET', `/api/hikes/${h2}/messages`, undefined, oud)).body.berichten, []);
    const eigen = await req('POST', `/api/hikes/${h2}/messages`, { aan: { soort: 'alle-leiding' }, tekst: 'Van oud' }, oud);
    assert.equal(eigen.body.van.contactId, null, 'niet onder het contact-id van een ander opgeslagen');
    const me = (await req('GET', '/api/auth/me', undefined, oud)).body;
    assert.equal(me.contact, null);
    assert.doesNotMatch(JSON.stringify(me), /Dora|0699/);
  }));

test('uitgezet team met open socket krijgt geen "alle patrouilles"/"iedereen"', () =>
  withChatHike(async ({ req, sock, send, anna, ta, tb, teamB, settle }) => {
    const [sa, sb] = await Promise.all([sock(ta), sock(tb)]);
    assert.equal((await req('POST', `/api/teams/${teamB}/disable`, {}, anna)).status, 200);
    await send(anna, { soort: 'alle-patrouilles' }, 'P');
    await send(anna, { soort: 'iedereen' }, 'I');
    await settle();
    assert.equal(sa.got.length, 2);
    assert.equal(sb.got.length, 0);
    assert.equal((await req('GET', '/api/patrol/messages', undefined, tb)).status, 403);
  }));

test('team verwijderen (concept) wist berichten aan dat team', () =>
  withChatHike(async ({ req, send, anna, teamA, db, hikeId }) => {
    assert.equal((await send(anna, { soort: 'patrouille', id: teamA }, 'Voor A')).status, 200);
    assert.equal((await send(anna, { soort: 'iedereen' }, 'Voor iedereen')).status, 200);
    assert.equal((await req('DELETE', `/api/teams/${teamA}`, undefined, anna)).status, 200);
    const rest = db.prepare('SELECT tekst FROM messages WHERE hike_id = ?').all(hikeId).map((r) => r.tekst);
    assert.deepEqual(rest, ['Voor iedereen']);
  }, { activate: false }));
