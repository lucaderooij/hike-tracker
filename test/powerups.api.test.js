// Ronde 2 Taak 11: POST /api/patrol/powerups/:soort (HTTP + socket).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { parseGpx } from '../server/geo/gpx.js';

const route = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8')).points;
const pts = route.map((p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p));
const overpass = JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8'));
const ALLES_AAN = { opRoute: { aan: true, strafMin: 5 }, welkKruispunt: { aan: true, strafMin: 5 }, terugNaarLaatste: { aan: true, strafMin: 10 } };

async function withHike(fn, { powerups = ALLES_AAN } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => overpass, now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const req = async (method, p, body, token, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const leiding = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  const hikeId = repo.createHike({ name: 'Abcoude', settings: powerups ? { powerups } : {} });
  repo.setRoute(hikeId, route, 4000);
  const cps = pts.filter((_, i) => i % 10 === 0).map((p, seq) => ({ seq, lat: p.lat, lon: p.lon, routeDistanceM: seq * 100 }));
  repo.replaceCheckpoints(hikeId, cps);
  const teamA = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const teamB = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const ta = (await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  const tb = (await req('POST', '/api/auth/team', { code: 'BBBBBB', name: 'Kees', phone: '0622222222' })).body.token;
  assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, leiding)).status, 200);
  assert.equal((await req('POST', `/api/hikes/${hikeId}/clock`, { action: 'start' }, leiding)).status, 200);
  const fix = (teamId, p, ts = clock.t, { accuracy = 5, receivedAt = clock.t } = {}) =>
    repo.insertFixes([{ hikeId, teamId, lat: p.lat, lon: p.lon, accuracy, ts, receivedAt }]);
  let n = 0;
  const buy = (soort, token = ta, key = `k${++n}`) => req('POST', `/api/patrol/powerups/${soort}`, {}, token,
    key === null ? {} : { 'Idempotency-Key': key });
  const sock = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  try {
    await fn({ req, repo, clock, leiding, ta, tb, teamA, teamB, hikeId, cps, fix, buy, sock });
  } finally { io.close(); await new Promise((r) => httpServer.close(() => r())); }
}

test('kopen: antwoord + precies één correctie "Power-up: …"; zelfde sleutel geeft hetzelfde antwoord zonder tweede correctie', () =>
  withHike(async ({ repo, teamA, fix, buy }) => {
    fix(teamA, pts[5]);
    const r = await buy('opRoute', undefined, 'sleutel-1');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.antwoord, { opRoute: true, afstandM: 0 });
    assert.equal(r.body.strafMin, 5);
    let corr = repo.listCorrections(teamA);
    assert.equal(corr.length, 1);
    assert.equal(corr[0].deltaMs, 5 * 60_000);
    assert.equal(corr[0].reason, 'Power-up: Zit ik goed?');
    const again = await buy('opRoute', undefined, 'sleutel-1');
    assert.equal(again.status, 200);
    assert.deepEqual(again.body.antwoord, r.body.antwoord);
    assert.equal(again.body.strafMin, 5);
    corr = repo.listCorrections(teamA);
    assert.equal(corr.length, 1);
  }));

test('Taak 10 (G12): herhaalde aankoop met dezelfde sleutel → opgeslagen antwoord, herhaald: true, oorspronkelijk tijdstip, geen nieuwe correctie', () =>
  withHike(async ({ repo, teamA, fix, buy, clock }) => {
    fix(teamA, pts[5]);
    const t0 = clock.t;
    const r = await buy('opRoute', undefined, 'sleutel-h');
    assert.equal(r.status, 200);
    assert.equal(r.body.herhaald, false);
    assert.equal(r.body.at, t0);
    clock.t += 5 * 60_000; fix(teamA, pts[20]); // later en elders: het antwoord blijft het opgeslagen antwoord
    const again = await buy('opRoute', undefined, 'sleutel-h');
    assert.equal(again.status, 200);
    assert.equal(again.body.herhaald, true);
    assert.equal(again.body.at, t0);
    assert.deepEqual(again.body.antwoord, r.body.antwoord);
    assert.equal(again.body.strafMin, 5);
    assert.equal(repo.listCorrections(teamA).length, 1);
    assert.equal(repo.listPowerupPurchases(teamA).length, 1);
  }));

test('tweede aankoop binnen 2 min → 409 "Even wachten"; daarna weer mogelijk; andere power-up mag wel', () =>
  withHike(async ({ repo, teamA, fix, buy, clock }) => {
    fix(teamA, pts[5]);
    assert.equal((await buy('opRoute')).status, 200);
    const r = await buy('opRoute');
    assert.equal(r.status, 409); assert.match(r.body.error, /Even wachten/);
    assert.equal(repo.listCorrections(teamA).length, 1);
    const w = await buy('welkKruispunt');
    assert.equal(w.status, 200); assert.equal(w.body.antwoord.nummer, 1);
    assert.equal(repo.listCorrections(teamA).at(-1).reason, 'Power-up: Bij welk kruispunt ben ik?');
    clock.t += 2 * 60_000; fix(teamA, pts[5]);
    assert.equal((await buy('opRoute')).status, 200);
    assert.equal(repo.listCorrections(teamA).length, 3);
  }));

test('gelijktijdige aankopen met dezelfde sleutel: één correctie', () => withHike(async ({ repo, teamA, fix, buy }) => {
  fix(teamA, pts[5]);
  const rs = await Promise.all([1, 2, 3].map(() => buy('opRoute', undefined, 'zelfde')));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(repo.listCorrections(teamA).length, 1);
}));

test('terugNaarLaatste: pad naar laatst afgestreepte kruispunt, correctie "Power-up: Breng mij terug" van 10 min', () =>
  withHike(async ({ repo, teamA, fix, buy, clock }) => {
    repo.insertHit({ teamId: teamA, checkpointSeq: 0, at: clock.t - 1000 });
    repo.insertHit({ teamId: teamA, checkpointSeq: 1, at: clock.t - 500 });
    fix(teamA, pts[30]);
    const r = await buy('terugNaarLaatste');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.antwoord.nummer, 2);
    assert.ok(Array.isArray(r.body.antwoord.pad) && r.body.antwoord.pad.length >= 2);
    assert.ok(r.body.antwoord.afstandM > 0);
    assert.equal(r.body.strafMin, 10);
    const c = repo.listCorrections(teamA);
    assert.equal(c.length, 1); assert.equal(c[0].deltaMs, 10 * 60_000); assert.equal(c[0].reason, 'Power-up: Breng mij terug');
  }));

test('weigeren zonder straf: geen sleutel (400), onbekende soort (404), uit (409), klok loopt niet (409), geen verse locatie (409)', () =>
  withHike(async ({ req, repo, teamA, ta, fix, buy, clock, leiding, hikeId }) => {
    assert.equal((await buy('opRoute', ta, null)).status, 400);
    assert.equal((await buy('vliegen')).status, 404);
    // Geen locatie
    let r = await buy('opRoute');
    assert.equal(r.status, 409); assert.match(r.body.error, /waar je bent/);
    fix(teamA, pts[5], clock.t - 3 * 60_000);
    r = await buy('opRoute');
    assert.equal(r.status, 409); assert.match(r.body.error, /waar je bent/);
    fix(teamA, pts[5]);
    // Uitgezet (gedeeltelijke PATCH houdt de rest)
    assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { powerups: { opRoute: { aan: false } } } }, leiding)).status, 200);
    const s = repo.getHike(hikeId).settings.powerups;
    assert.deepEqual(s.opRoute, { aan: false, strafMin: 5 });
    assert.deepEqual(s.welkKruispunt, { aan: true, strafMin: 5 });
    r = await buy('opRoute');
    assert.equal(r.status, 409);
    // Klok gepauzeerd
    assert.equal((await req('POST', `/api/hikes/${hikeId}/clock`, { action: 'pause' }, leiding)).status, 200);
    r = await buy('welkKruispunt');
    assert.equal(r.status, 409); assert.match(r.body.error, /klok/i);
    assert.equal(repo.listCorrections(teamA).length, 0);
  }));

test('oude hike zonder powerups-instelling: alles uit (409)', () => withHike(async ({ repo, teamA, fix, buy }) => {
  fix(teamA, pts[5]);
  assert.equal((await buy('opRoute')).status, 409);
  assert.equal(repo.listCorrections(teamA).length, 0);
}, { powerups: null }));

test('instellingen valideren: aan boolean, strafMin geheel 0–60', () => withHike(async ({ req, leiding, hikeId }) => {
  for (const bad of [{ opRoute: { aan: 'ja' } }, { opRoute: { strafMin: 61 } }, { opRoute: { strafMin: 2.5 } },
    { vliegen: { aan: true } }, { opRoute: 5 }, []]) {
    const r = await req('PATCH', `/api/hikes/${hikeId}`, { settings: { powerups: bad } }, leiding);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { powerups: { welkKruispunt: { strafMin: 0 } } } }, leiding)).status, 200);
}));

test('strafMin 0: antwoord zonder correctie', () => withHike(async ({ repo, teamA, fix, buy }) => {
  fix(teamA, pts[5]);
  const r = await buy('opRoute');
  assert.equal(r.status, 200); assert.equal(r.body.strafMin, 0);
  assert.equal(repo.listCorrections(teamA).length, 0);
}, { powerups: { opRoute: { aan: true, strafMin: 0 } } }));

test('privacy: antwoord en events bevatten nooit gegevens van andere teams; leiding krijgt het powerup-event', () =>
  withHike(async ({ teamA, teamB, ta, tb, leiding, fix, buy, sock, clock, repo, cps }) => {
    fix(teamB, pts[45]); repo.insertHit({ teamId: teamB, checkpointSeq: 4, at: clock.t - 100 });
    fix(teamA, pts[5]);
    const sl = await sock(leiding), sa = await sock(ta), sb = await sock(tb);
    const got = { l: [], a: [], b: [] };
    sl.on('powerup', (m) => got.l.push(m)); sa.on('powerup', (m) => got.a.push(m)); sb.on('powerup', (m) => got.b.push(m));
    const r = await buy('terugNaarLaatste');
    assert.equal(r.status, 200);
    const txt = JSON.stringify(r.body);
    assert.ok(!txt.includes('Geel') && !txt.includes(String(pts[45].lat)), txt.slice(0, 200));
    assert.equal(r.body.antwoord.nummer, null); // team A heeft niets afgestreept (wel team B)
    assert.notEqual(r.body.antwoord.nummer, 5);
    const eind = r.body.antwoord.pad.at(-1);
    assert.ok(Math.abs(eind[0] - cps[4].lat) > 1e-4 || Math.abs(eind[1] - cps[4].lon) > 1e-4, 'pad eindigt niet bij checkpoint van team B');
    assert.deepEqual(Object.keys(r.body).sort(), ['antwoord', 'at', 'herhaald', 'strafMin']);
    for (let i = 0; i < 50 && !got.l.length; i++) await new Promise((x) => setTimeout(x, 10));
    await new Promise((x) => setTimeout(x, 50));
    assert.deepEqual(got.l, [{ teamId: teamA, soort: 'terugNaarLaatste', strafMin: 10, at: clock.t }]);
    assert.deepEqual(got.a, []); assert.deepEqual(got.b, []);
    sl.close(); sa.close(); sb.close();
  }));

test('alleen teamtoken: leiding krijgt 403', () => withHike(async ({ req, leiding }) => {
  const r = await req('POST', '/api/patrol/powerups/opRoute', {}, leiding, { 'Idempotency-Key': 'x' });
  assert.equal(r.status, 403);
}));

test('versheid: oude nauwkeurige fix + verse onnauwkeurige fix → 409 zonder correctie', () => withHike(async ({ repo, teamA, fix, buy, clock }) => {
  fix(teamA, pts[5], clock.t - 3 * 60_000, { receivedAt: clock.t - 3 * 60_000 });
  fix(teamA, pts[5], clock.t, { accuracy: 500 });
  const r = await buy('opRoute');
  assert.equal(r.status, 409); assert.match(r.body.error, /waar je bent/);
  assert.equal(repo.listCorrections(teamA).length, 0);
}));

test('versheid: ts in de toekomst maar oud ontvangen → 409 zonder correctie', () => withHike(async ({ repo, teamA, fix, buy, clock }) => {
  fix(teamA, pts[5], clock.t + 60_000, { receivedAt: clock.t - 5 * 60_000 });
  const r = await buy('opRoute');
  assert.equal(r.status, 409); assert.match(r.body.error, /waar je bent/);
  assert.equal(repo.listCorrections(teamA).length, 0);
}));

test('Idempotency-Key: andere soort met dezelfde sleutel → 409; te lange sleutel → 400 met eigen melding', () =>
  withHike(async ({ repo, teamA, fix, buy, ta }) => {
    fix(teamA, pts[5]);
    assert.equal((await buy('opRoute', ta, 'k-x')).status, 200);
    const r = await buy('welkKruispunt', ta, 'k-x');
    assert.equal(r.status, 409); assert.equal(r.body.antwoord, undefined);
    assert.equal(repo.listCorrections(teamA).length, 1);
    const l = await buy('welkKruispunt', ta, 'x'.repeat(201));
    assert.equal(l.status, 400); assert.match(l.body.error, /te lang/);
  }));

// Ronde 2 Taak 12: patrouillescherm kent de aangezette power-ups; leiding ziet de aankopen per team.
test('/api/patrol/status: alleen aangezette power-ups met naam en straftijd', () => withHike(async ({ req, ta }) => {
  const st = await req('GET', '/api/patrol/status', undefined, ta);
  assert.deepEqual(st.body.powerups, [
    { soort: 'opRoute', naam: 'Zit ik goed?', strafMin: 5 },
    { soort: 'welkKruispunt', naam: 'Bij welk kruispunt ben ik?', strafMin: 5 },
    { soort: 'terugNaarLaatste', naam: 'Breng mij terug', strafMin: 10 }]);
}).then(() => withHike(async ({ req, ta }) => {
  assert.deepEqual((await req('GET', '/api/patrol/status', undefined, ta)).body.powerups, []);
}, { powerups: null })));

test('/api/patrol/status: uitgezette power-up ontbreekt', () => withHike(async ({ req, ta }) => {
  assert.deepEqual((await req('GET', '/api/patrol/status', undefined, ta)).body.powerups.map((p) => p.soort), ['opRoute', 'terugNaarLaatste']);
}, { powerups: { ...ALLES_AAN, welkKruispunt: { aan: false, strafMin: 5 } } }));

test('/live: per team de gekochte power-ups (alleen eigen team), zonder antwoord', () => withHike(async ({ req, leiding, ta, hikeId, teamA, teamB, fix, buy }) => {
  fix(teamA, pts[5]);
  assert.equal((await buy('opRoute')).status, 200);
  const live = await req('GET', `/api/hikes/${hikeId}/live`, undefined, leiding);
  const a = live.body.teams.find((t) => t.id === teamA), b = live.body.teams.find((t) => t.id === teamB);
  assert.equal(a.powerups.length, 1);
  assert.equal(a.powerups[0].soort, 'opRoute'); assert.equal(a.powerups[0].naam, 'Zit ik goed?');
  assert.equal(a.powerups[0].strafMin, 5); assert.equal(typeof a.powerups[0].at, 'number');
  assert.equal(a.powerups[0].antwoord, undefined);
  assert.deepEqual(b.powerups, []);
  assert.equal((await req('GET', `/api/hikes/${hikeId}/live`, undefined, ta)).status, 403); // alleen leiding
}));
