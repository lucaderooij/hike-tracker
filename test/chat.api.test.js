// Ronde 2 Taak 13 (F16, K8): chat van leiding naar leiding en patrouilles — API, validatie en socket-rooms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withChatHike } from './helpers/chatHike.js';

test('leiding stuurt naar elke soort ontvanger; antwoord met afzender, ontvanger, tekst en tijd (geen telefoonnummer)', () =>
  withChatHike(async ({ send, anna, bert, cid, teamA, hikeId, clock }) => {
    for (const aan of [{ soort: 'alle-leiding' }, { soort: 'alle-patrouilles' }, { soort: 'iedereen' },
      { soort: 'patrouille', id: teamA }, { soort: 'leiding', id: cid(bert) }]) {
      const r = await send(anna, aan, '  Kom naar de start  ');
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.tekst, 'Kom naar de start');
      assert.equal(r.body.hikeId, hikeId);
      assert.equal(r.body.at, clock.t);
      assert.deepEqual(r.body.van, { naam: 'Anna', contactId: cid(anna) });
      assert.equal(r.body.aan.soort, aan.soort);
      assert.doesNotMatch(JSON.stringify(r.body), /06\d{8}|\+316/);
    }
    const p = await send(anna, { soort: 'patrouille', id: teamA });
    assert.equal(p.body.aan.naam, 'Rood');
    const l = await send(anna, { soort: 'leiding', id: cid(bert) });
    assert.equal(l.body.aan.naam, 'Bert');
  }));

test('validatie: lege tekst, te lange tekst (max. 500), onbekende ontvanger → 400; 500 tekens mag', () =>
  withChatHike(async ({ send, anna, teamC, cid, ta }) => {
    assert.equal((await send(anna, { soort: 'iedereen' }, '   ')).status, 400);
    const lang = await send(anna, { soort: 'iedereen' }, 'x'.repeat(501));
    assert.equal(lang.status, 400); assert.match(lang.body.error, /500 tekens/);
    assert.equal((await send(anna, { soort: 'iedereen' }, 'x'.repeat(500))).status, 200);
    assert.equal((await send(anna, { soort: 'iets' })).status, 400);
    assert.equal((await send(anna, undefined)).status, 400);
    assert.equal((await send(anna, { soort: 'patrouille', id: 9999 })).status, 400);
    assert.equal((await send(anna, { soort: 'patrouille', id: teamC })).status, 400, 'uitgezette patrouille');
    assert.equal((await send(anna, { soort: 'leiding', id: 9999 })).status, 400);
    assert.equal((await send(anna, { soort: 'leiding', id: cid(ta) })).status, 400, 'teamcontact is geen leiding');
    assert.equal((await send(anna, { soort: 'iedereen' }, 42)).status, 400);
  }));

test('patrouilles kunnen niet sturen (403); zonder token 401; onbekende hike 404', () =>
  withChatHike(async ({ req, send, ta, anna, hikeId }) => {
    assert.equal((await send(ta, { soort: 'iedereen' })).status, 403);
    assert.equal((await send(null, { soort: 'iedereen' })).status, 401);
    assert.equal((await req('POST', `/api/hikes/${hikeId + 99}/messages`, { aan: { soort: 'iedereen' }, tekst: 'x' }, anna)).status, 404);
    assert.equal((await req('GET', `/api/hikes/${hikeId}/messages`, undefined, ta)).status, 403);
  }));

test('ontvangerslijst: alleen aangezette patrouilles en leiding met naam (zonder telefoon, zonder jezelf)', () =>
  withChatHike(async ({ req, hikeId, anna, cid, bert, carl, teamA, teamB }) => {
    const r = await req('GET', `/api/hikes/${hikeId}/messages/ontvangers`, undefined, anna);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.patrouilles.map((t) => t.id), [teamA, teamB]);
    // Op naam; 'Tijdelijk' logde in vóór het activeren (contact zonder hike) en telt ook mee.
    assert.deepEqual(r.body.leiding.map((l) => l.naam), ['Bert', 'Carl', 'Tijdelijk']);
    assert.equal(r.body.leiding[0].id, cid(bert));
    assert.ok(!r.body.leiding.some((l) => l.id === cid(anna)));
    assert.doesNotMatch(JSON.stringify(r.body), /06\d{8}|\+316/);
  }));

test('leiding-lijst: berichten voor of van mij, oudste eerst; patrouille-lijst: alleen eigen, alle-patrouilles en iedereen', () =>
  withChatHike(async ({ send, anna, bert, cid, teamA, teamB, ta, tb, clock, leidingList, patrolList }) => {
    const ids = {};
    const s = async (naam, tk, aan) => { clock.t += 1000; ids[naam] = (await send(tk, aan, naam)).body.id; };
    await s('allL', anna, { soort: 'alle-leiding' });
    await s('allP', anna, { soort: 'alle-patrouilles' });
    await s('ied', bert, { soort: 'iedereen' });
    await s('totA', bert, { soort: 'patrouille', id: teamA });
    await s('totB', anna, { soort: 'patrouille', id: teamB });
    await s('bertNaarAnna', bert, { soort: 'leiding', id: cid(anna) });
    const a = (await leidingList(anna)).berichten.map((m) => m.tekst);
    assert.deepEqual(a, ['allL', 'allP', 'ied', 'totB', 'bertNaarAnna']); // niet: Bert → patrouille A
    const b = (await leidingList(bert)).berichten.map((m) => m.tekst);
    assert.deepEqual(b, ['allL', 'ied', 'totA', 'bertNaarAnna']);
    assert.deepEqual((await patrolList(ta)).berichten.map((m) => m.tekst), ['allP', 'ied', 'totA']);
    assert.deepEqual((await patrolList(tb)).berichten.map((m) => m.tekst), ['allP', 'ied', 'totB']);
    const pm = (await patrolList(ta)).berichten[0];
    assert.equal(pm.van.naam, 'Anna'); assert.equal(typeof pm.at, 'number');
  }));

test('socket: leiding-sockets komen in leiding:<contactId>; patrouille op een concept-hike krijgt niets', () =>
  withChatHike(async ({ req, sock, send, anna, ta, patrolList, hikeId, settle }) => {
    const sa = await sock(ta).catch((e) => e);
    assert.ok(sa instanceof Error, 'concept-hike: teamsocket geweigerd');
    assert.equal((await patrolList(ta))?.berichten, undefined);
    assert.equal((await req('GET', '/api/patrol/messages', undefined, ta)).status, 403);
    // Leiding mag in een concept al sturen (bv. aan alle leiding); niemand op een patrouillescherm ziet het.
    const s = await sock(anna);
    assert.equal((await send(anna, { soort: 'alle-leiding' })).status, 200);
    await settle();
    assert.equal(s.got.length, 1, 'afzender krijgt het via leiding:<eigen contact>');
    assert.equal(s.got[0].hikeId, hikeId);
  }, { activate: false }));
