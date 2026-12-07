// Ronde 5 Taak 2 (I2, I3, I5, P1–P6): QR bij start en finish — API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb, migrate } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { ARCHIVED_MSG } from '../server/services/hikeService.js';
import { DISABLED_MSG } from '../server/auth.js';

async function withScan(fn, { activate = true, qr = { aan: true } } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const clock = { t: 10_000_000 };
  const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const raw = (method, p, body, token) => fetch(base + p, { method, headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const req = async (method, p, body, token) => {
    const r = await raw(method, p, body, token);
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const hikeId = repo.createHike({ name: 'QR' });
  // Start (52.2, 4.9), finish (52.21, 4.91).
  repo.setRoute(hikeId, [[52.2, 4.9], [52.21, 4.91]], 4000);
  const teamA = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const teamB = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const ta = (await req('POST', '/api/auth/team', { code: 'AAAAAA', name: 'Piet', phone: '0611111111' })).body.token;
  const tb = (await req('POST', '/api/auth/team', { code: 'BBBBBB', name: 'Kees', phone: '0622222222' })).body.token;
  const anna = (await req('POST', '/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).body.token;
  if (qr) assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr } }, anna)).status, 200);
  if (activate) assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, anna)).status, 200);
  // Code uit de <title> van de SVG.
  const urlUit = (svg) => new URL(/<title>([^<]*)<\/title>/.exec(svg)[1].replace(/&amp;/g, '&'));
  const code = async (soort) => {
    const r = await raw('GET', `/api/hikes/${hikeId}/qr/${soort}.svg`, undefined, anna);
    assert.equal(r.status, 200);
    return Object.fromEntries(urlUit(await r.text()).searchParams);
  };
  const scan = (c, token, extra = {}) => req('POST', '/api/scan', { ...c, ...extra }, token);
  const sockets = [];
  const sock = (tk) => new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token: tk }, transports: ['websocket'], reconnection: false });
    sockets.push(s); s.got = [];
    s.on('scan', (m) => s.got.push(m));
    s.on('connect', () => resolve(s)); s.on('connect_error', reject);
  });
  try {
    await fn({ req, raw, repo, db, clock, hikeId, teamA, teamB, ta, tb, anna, code, scan, sock, urlUit });
  } finally {
    for (const s of sockets) s.close();
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
const scansVan = (db, teamId) => db.prepare('SELECT * FROM scans WHERE team_id = ? ORDER BY id').all(teamId);

test('patrouillescan van start start de klok met by qr en een rij in scans', () => withScan(async ({ repo, db, teamA, ta, code, scan }) => {
  const r = await scan(await code('start'), ta);
  assert.equal(r.status, 200);
  assert.equal(r.body.resultaat, 'gestart'); assert.equal(r.body.klok.status, 'running');
  assert.equal(typeof r.body.tekst, 'string'); assert.equal(r.body.gpsControle, true);
  const ev = repo.listClockEvents(teamA);
  assert.equal(ev.length, 1); assert.equal(ev[0].by, 'qr'); assert.equal(ev[0].type, 'start');
  const s = scansVan(db, teamA);
  assert.equal(s.length, 1); assert.equal(s[0].soort, 'start'); assert.equal(s[0].resultaat, 'gestart'); assert.equal(s[0].door, 'patrouille');
  // Nog een keer: al gestart, niets aan de klok.
  assert.equal((await scan(await code('start'), ta)).body.resultaat, 'al_gestart');
  assert.equal(repo.listClockEvents(teamA).length, 1);
}));

test('verkeerde k → 403, klok en scans onveranderd; na nieuw → oude code 403', () => withScan(async ({ req, repo, db, hikeId, teamA, ta, anna, code, scan }) => {
  const c = await code('start');
  const r = await scan({ ...c, k: 'AAAAAAAAAAAAAAAA' }, ta);
  assert.equal(r.status, 403); assert.ok(r.body.error);
  assert.equal(repo.listClockEvents(teamA).length, 0); assert.equal(scansVan(db, teamA).length, 0);
  assert.equal((await req('POST', `/api/hikes/${hikeId}/qr/nieuw`, {}, anna)).status, 200);
  assert.equal((await scan(c, ta)).status, 403);
  assert.equal(repo.listClockEvents(teamA).length, 0);
  assert.equal((await scan(await code('start'), ta)).status, 200);
}));

test('team-code: patrouille → 403, leiding → stop met by naam', () => withScan(async ({ req, raw, repo, db, hikeId, teamA, ta, anna, code, scan, urlUit, clock }) => {
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { leidingScant: { aan: true } } } }, anna)).status, 200);
  // Zonder lopende klok: geen eigen code.
  assert.equal((await raw('GET', '/api/scan/mijn-code.svg', undefined, ta)).status, 409);
  await scan(await code('start'), ta);
  const svg = await raw('GET', '/api/scan/mijn-code.svg', undefined, ta);
  assert.equal(svg.status, 200);
  const c = Object.fromEntries(urlUit(await svg.text()).searchParams);
  assert.equal(c.s, 'team'); assert.equal(Number(c.team), teamA);
  assert.equal((await raw('GET', '/api/scan/mijn-code.svg', undefined, anna)).status, 403);
  const geweigerd = await scan(c, ta);
  assert.equal(geweigerd.status, 403); assert.equal(geweigerd.body.error, 'Alleen leiding kan deze code scannen.');
  assert.equal(repo.listClockEvents(teamA).length, 1);
  // De afgedrukte finish finisht nu niet meer.
  clock.t += 60 * 60_000;
  const f = await scan(await code('finish'), ta);
  assert.equal(f.body.resultaat, 'finish_via_leiding'); assert.equal(repo.listClockEvents(teamA).length, 1);
  const r = await scan(c, anna);
  assert.equal(r.status, 200); assert.equal(r.body.resultaat, 'gefinisht');
  const ev = repo.listClockEvents(teamA).at(-1);
  assert.equal(ev.type, 'stop'); assert.equal(ev.by, 'Anna');
  assert.equal(scansVan(db, teamA).at(-1).door, 'leiding:Anna');
}));

test('concept → 409 wacht; afgerond → 409 ARCHIVED_MSG', () => withScan(async ({ req, hikeId, ta, anna, code, scan }) => {
  const c = await code('start');
  const r = await scan(c, ta);
  assert.equal(r.status, 409); assert.match(r.body.error, /^De hike is nog niet begonnen/);
  assert.equal((await req('POST', `/api/hikes/${hikeId}/activate`, {}, anna)).status, 200);
  assert.equal((await req('POST', `/api/hikes/${hikeId}/finish`, {}, anna)).status, 200);
  const f = await scan(c, ta);
  assert.equal(f.status, 409); assert.equal(f.body.error, ARCHIVED_MSG);
}, { activate: false }));

test('uitgeschakelde patrouille → 403 DISABLED_MSG; zonder login → 401 met gpsControle', () => withScan(async ({ req, repo, teamB, tb, anna, code, scan }) => {
  assert.equal((await req('POST', `/api/teams/${teamB}/disable`, {}, anna)).status, 200);
  const c = await code('start');
  const r = await scan(c, tb);
  assert.equal(r.status, 403); assert.equal(r.body.error, DISABLED_MSG);
  assert.equal(repo.listClockEvents(teamB).length, 0);
  const n = await scan(c);
  assert.equal(n.status, 401); assert.equal(n.body.gpsControle, true); assert.ok(n.body.error);
}));

test('QR uit → 409; finish te vroeg → geweigerd, melding; minimale looptijd uit voorstel', () => withScan(async ({ req, repo, db, hikeId, teamA, ta, anna, code, scan, clock, sock }) => {
  const s = await sock(anna);
  await scan(await code('start'), ta);
  clock.t += 3 * 60_000;
  const f = await scan(await code('finish'), ta);
  assert.equal(f.body.resultaat, 'te_vroeg'); assert.match(f.body.tekst, /40 min/);
  assert.equal(repo.listClockEvents(teamA).length, 1);
  assert.equal(scansVan(db, teamA).at(-1).melding, 'te_vroeg');
  clock.t += 40 * 60_000;
  assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'gefinisht');
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(s.got.some((m) => m.teamId === teamA && m.resultaat === 'te_vroeg' && m.melding === 'te_vroeg'));
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { aan: false } } }, anna)).status, 200);
  assert.equal((await scan(await code('start'), ta)).status, 409);
}));

test('melding afstand via realtime en GET /scans; gezien zet gezien_op', () => withScan(async ({ req, db, hikeId, teamA, ta, anna, code, scan, sock }) => {
  const s = await sock(anna);
  // ± 111 m ten noorden van de start, accuracy 10 → zeker verder dan 50 m.
  const r = await scan(await code('start'), ta, { lat: 52.201, lon: 4.9, accuracy: 10 });
  assert.equal(r.body.resultaat, 'gestart');
  await new Promise((res) => setTimeout(res, 80));
  const m = s.got.find((x) => x.melding === 'afstand');
  assert.ok(m); assert.equal(m.teamId, teamA); assert.equal(m.resultaat, 'gestart');
  const lijst = await req('GET', `/api/hikes/${hikeId}/scans`, undefined, anna);
  assert.equal(lijst.status, 200);
  const rij = lijst.body.find((x) => x.melding === 'afstand');
  assert.ok(rij && rij.afstandM > 100); assert.equal(rij.gezienOp, null); assert.equal(rij.teamName, 'Rood');
  assert.equal((await req('GET', `/api/hikes/${hikeId}/scans`, undefined, ta)).status, 403);
  assert.equal((await req('POST', `/api/scans/${rij.id}/gezien`, {}, ta)).status, 403);
  assert.equal((await req('POST', `/api/scans/${rij.id}/gezien`, {}, anna)).status, 200);
  const na = db.prepare('SELECT gezien_op, gezien_door FROM scans WHERE id = ?').get(rij.id);
  assert.ok(na.gezien_op > 0); assert.equal(na.gezien_door, 'Anna');
  assert.equal((await req('POST', '/api/scans/9999/gezien', {}, anna)).status, 404);
}));

test('scan wint van een recente GPS-start: correctie', () => withScan(async ({ repo, teamA, ta, code, scan, clock }) => {
  repo.insertClockEvent({ teamId: teamA, type: 'start', at: clock.t, by: 'auto' });
  clock.t += 10 * 60_000;
  const r = await scan(await code('start'), ta);
  assert.equal(r.body.resultaat, 'gestart');
  const c = repo.listCorrections(teamA);
  assert.equal(c.length, 1); assert.equal(c[0].deltaMs, -10 * 60_000); assert.equal(c[0].reason, 'QR-start vervangt GPS-start');
  assert.equal(repo.listClockEvents(teamA).length, 1);
  // Tweede startscan binnen het venster: geen tweede correctie.
  clock.t += 2 * 60_000;
  assert.equal((await scan(await code('start'), ta)).body.resultaat, 'al_gestart');
  assert.equal(repo.listCorrections(teamA).length, 1);
}));

test('één code: startfinish na valse GPS-start vervangt de start, daarna te vroeg', () => withScan(async ({ req, repo, hikeId, teamA, ta, anna, code, scan, clock }) => {
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { codes: 'een' } } }, anna)).status, 200);
  repo.insertClockEvent({ teamId: teamA, type: 'start', at: clock.t, by: 'auto' });
  clock.t += 5 * 60_000;
  assert.equal((await scan(await code('startfinish'), ta)).body.resultaat, 'gestart');
  assert.equal(repo.listCorrections(teamA).length, 1); assert.equal(repo.listCorrections(teamA)[0].deltaMs, -5 * 60_000);
  clock.t += 60_000;
  assert.equal((await scan(await code('startfinish'), ta)).body.resultaat, 'te_vroeg');
  assert.equal(repo.listCorrections(teamA).length, 1); assert.equal(repo.listClockEvents(teamA).length, 1);
}));

test('SVG-routes vragen leiding; wissel 409 als uit, anders svg + geldigTot', () => withScan(async ({ req, raw, hikeId, ta, anna, scan, urlUit, clock, repo, teamA, code }) => {
  for (const p of ['qr/start.svg', 'qr/wissel']) {
    assert.equal((await raw('GET', `/api/hikes/${hikeId}/${p}`)).status, 401);
    assert.equal((await raw('GET', `/api/hikes/${hikeId}/${p}`, undefined, ta)).status, 403);
  }
  assert.equal((await raw('POST', `/api/hikes/${hikeId}/qr/nieuw`, {}, ta)).status, 403);
  assert.equal((await raw('GET', `/api/hikes/${hikeId}/qr/wissel.svg`, undefined, anna)).status, 404);
  assert.equal((await req('GET', `/api/hikes/${hikeId}/qr/wissel`, undefined, anna)).status, 409);
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { wisselCode: { aan: true }, minLooptijd: { aan: false } } } }, anna)).status, 200);
  const w = await req('GET', `/api/hikes/${hikeId}/qr/wissel`, undefined, anna);
  assert.equal(w.status, 200); assert.ok(w.body.geldigTot > clock.t);
  const c = Object.fromEntries(urlUit(w.body.svg).searchParams);
  assert.equal(c.s, 'wissel');
  await scan(await code('start'), ta);
  clock.t += 60_000; // t − 2 → ongeldig
  assert.equal((await scan(c, ta)).status, 403);
  const w2 = Object.fromEntries(urlUit((await req('GET', `/api/hikes/${hikeId}/qr/wissel`, undefined, anna)).body.svg).searchParams);
  assert.equal((await scan(w2, ta)).body.resultaat, 'gefinisht');
  assert.equal(repo.listClockEvents(teamA).at(-1).by, 'qr');
}));

test('validateQr: onbekende sleutels, codes, minuten → 400', () => withScan(async ({ req, hikeId, anna, repo }) => {
  for (const qr of [{ x: 1 }, { codes: 'drie' }, { minLooptijd: { minuten: 4 } }, { minLooptijd: { minuten: 601 } },
    { minLooptijd: { minuten: 10.5 } }, { aan: 'ja' }, { gpsControle: { aan: 1 } }, { wisselCode: { x: true } }, 'aan', { route: { aan: true } }]) {
    const r = await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr } }, anna);
    assert.equal(r.status, 400, JSON.stringify(qr)); assert.match(r.body.error, /QR|code|looptijd|minuten|Ongeldig/i);
  }
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { codes: 'een', minLooptijd: { minuten: 30 } } } }, anna)).status, 200);
  const q = repo.getHike(hikeId).settings.qr;
  assert.equal(q.codes, 'een'); assert.deepEqual(q.minLooptijd, { aan: true, minuten: 30 }); assert.equal(q.aan, true);
  assert.equal((await req('PATCH', `/api/hikes/${hikeId}`, { settings: { qr: { minLooptijd: { minuten: null } } } }, anna)).status, 200);
}, { activate: false }));

test('nieuwe hike heeft QR standaard uit; zonder sleutel geen geldige scan', () => withScan(async ({ repo, hikeId, ta, scan, req, anna }) => {
  assert.equal(repo.getHike(hikeId).settings.qr.aan, false);
  assert.equal((await scan({ h: String(hikeId), s: 'start', k: 'xxxxxxxxxxxxxxxx' }, ta)).status, 403);
  assert.equal((await req('POST', '/api/scan', { h: 'x', s: 'start', k: 'y' }, ta)).status, 400);
}, { qr: null }));

test('migratie: database zonder scans en qr_sleutel start zonder fouten', () => {
  const schema = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  assert.ok(!/CREATE TABLE[^(]*scans/i.test(schema) && !schema.includes('qr_sleutel'));
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schema);
  db.prepare("INSERT INTO hikes (id, name, status, settings_json, created_at) VALUES (1, 'Oud', 'finished', '{}', 1)").run();
  migrate(db); migrate(db);
  assert.ok(db.prepare('PRAGMA table_info(hikes)').all().some((c) => c.name === 'qr_sleutel'));
  const cols = db.prepare('PRAGMA table_info(scans)').all().map((c) => c.name);
  for (const c of ['id', 'hike_id', 'team_id', 'soort', 'resultaat', 'door', 'lat', 'lon', 'accuracy', 'afstand_m', 'melding', 'gezien_op', 'gezien_door', 'at']) {
    assert.ok(cols.includes(c), c);
  }
  const repo = createRepo(db);
  assert.equal(repo.getHike(1).name, 'Oud');
  assert.equal(repo.qrSleutel(1), null);
});

// Eindreview ronde 5 M-1: "scan wint" na een pauze trekt de looptijd af, niet de wandkloktijd.
test('scan wint na GPS-start, pauze en hervat: looptijd bij de scan precies 0; minLooptijd telt vanaf de scan', () => withScan(async ({ repo, teamA, ta, code, scan, clock }) => {
  repo.insertClockEvent({ teamId: teamA, type: 'start', at: clock.t, by: 'auto' });
  clock.t += 3 * 60_000;
  repo.insertClockEvent({ teamId: teamA, type: 'pause', at: clock.t, by: 'Anna' });
  clock.t += 5 * 60_000;
  repo.insertClockEvent({ teamId: teamA, type: 'resume', at: clock.t, by: 'Anna' });
  clock.t += 2 * 60_000;
  const r = await scan(await code('start'), ta);
  assert.equal(r.body.resultaat, 'gestart');
  const c = repo.listCorrections(teamA);
  assert.equal(c.length, 1); assert.equal(c[0].deltaMs, -5 * 60_000);
  // 39 min na de scan (44 min na de valse start): nog te vroeg (voorstel 40 min).
  clock.t += 39 * 60_000;
  assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'te_vroeg');
  clock.t += 2 * 60_000;
  assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'gefinisht');
}));

// Eindreview ronde 5 M-2: hoogstens één open te_vroeg-melding per patrouille; een herhaling geeft geen nieuwe melding.
test('herhaalde te vroege finish-scan: direct gezien, geen nieuwe realtime melding', () => withScan(async ({ req, hikeId, db, teamA, teamB, ta, tb, anna, code, scan, clock, sock }) => {
  const s = await sock(anna);
  await scan(await code('start'), ta); await scan(await code('start'), tb);
  clock.t += 60_000;
  for (let i = 0; i < 3; i++) assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'te_vroeg');
  assert.equal((await scan(await code('finish'), tb)).body.resultaat, 'te_vroeg');
  await new Promise((r) => setTimeout(r, 80));
  const open = (await req('GET', `/api/hikes/${hikeId}/scans`, undefined, anna)).body.filter((x) => x.melding === 'te_vroeg' && x.gezienOp == null);
  assert.deepEqual(open.map((x) => x.teamId).sort(), [teamA, teamB].sort());
  assert.equal(scansVan(db, teamA).filter((x) => x.melding === 'te_vroeg').length, 3);
  assert.equal(s.got.filter((m) => m.teamId === teamA && m.melding === 'te_vroeg').length, 1);
  // Is de open melding gezien, dan geeft een nieuwe te vroege scan weer één melding.
  assert.equal((await req('POST', `/api/scans/${open.find((x) => x.teamId === teamA).id}/gezien`, {}, anna)).status, 200);
  await scan(await code('finish'), ta);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(s.got.filter((m) => m.teamId === teamA && m.melding === 'te_vroeg').length, 2);
}));

// Fix 2: "scan wint" en minLooptijd negeren straffen en handmatige correcties (alleen de vervang-correctie telt).
test('scan wint met straf tussen GPS-start en scan: straf blijft, vervang = −kale looptijd; minLooptijd zonder straf', () => withScan(async ({ repo, teamA, ta, code, scan, clock }) => {
  repo.insertClockEvent({ teamId: teamA, type: 'start', at: clock.t, by: 'auto' });
  clock.t += 2 * 60_000;
  repo.insertCorrection({ teamId: teamA, deltaMs: 10 * 60_000, reason: 'Straf power-up', by: 'Anna', at: clock.t });
  clock.t += 4 * 60_000;
  assert.equal((await scan(await code('start'), ta)).body.resultaat, 'gestart');
  const c = repo.listCorrections(teamA);
  const vervang = c.find((x) => x.reason === 'QR-start vervangt GPS-start');
  assert.equal(vervang.deltaMs, -6 * 60_000);
  assert.equal(6 * 60_000 + c.reduce((t, x) => t + x.deltaMs, 0), 10 * 60_000); // totaal = kale looptijd 6 + correcties: 0 + straf 10 min
  // Met de straf meegeteld zou 31 min al 41 min zijn; minLooptijd (40 min) telt zonder straf.
  clock.t += 31 * 60_000;
  assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'te_vroeg');
  clock.t += 10 * 60_000;
  assert.equal((await scan(await code('finish'), ta)).body.resultaat, 'gefinisht');
}));
