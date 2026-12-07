// Ronde 5 Taak 6 (I10, P9–P11): voorstellen na de hike — service, migratie en API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb, migrate } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createHikeService } from '../server/services/hikeService.js';
import { createVoorstelService } from '../server/services/voorstelService.js';
// Een greep uit WIJZIGENDE_ENDPOINTS (archive.readonly.test.js; niet importeren, dan draaien die tests hier dubbel).
const WIJZIGENDE_ENDPOINTS = [
  ['instellingen', 'PATCH', (i) => `/api/hikes/${i.hikeId}`, { settings: { radiusM: 20 } }],
  ['override', 'PUT', (i) => `/api/teams/${i.teamId}/checkpoints/1`, { status: 'hit' }],
  ['klok team', 'POST', (i) => `/api/teams/${i.teamId}/clock`, { action: 'start' }],
  ['correctie toevoegen', 'POST', (i) => `/api/teams/${i.teamId}/corrections`, { deltaSeconds: 60, reason: 'Straf' }],
  ['checkpoint toevoegen', 'POST', (i) => `/api/hikes/${i.hikeId}/checkpoints`, { lat: 52.2, lon: 4.9 }],
];

const LAT0 = 52.25, LON0 = 4.9, M = 111_195, K = Math.cos((LAT0 * Math.PI) / 180);
const ll = (x, y) => ({ lat: LAT0 + y / M, lon: LON0 + x / (M * K) });
const T = Date.UTC(2026, 5, 6, 8);
const XS = [100, 250, 400, 550];
let codeNr = 0;

/** Hike met route, 4 checkpoints, twee patrouilles met een goed spoor; live alleen cp 0 (A) en niets (B). */
function vulHike(repo, { status = 'concept' } = {}) {
  const hikeId = repo.createHike({ name: 'Voorstel', date: '2026-06-06' });
  repo.setRoute(hikeId, [ll(0, 0), ll(700, 0)], 700);
  repo.replaceCheckpoints(hikeId, XS.map((x, seq) => ({ seq, ...ll(x, 0), routeDistanceM: x })));
  const teams = ['A', 'B'].map((n, i) => repo.createTeam({ hikeId, name: n, color: ['rood', 'geel'][i], code: `${n}${String(++codeNr).padStart(5, 'A')}` }));
  for (const teamId of teams) {
    const f = [];
    for (let i = 0, x = 0; x <= 650; i++, x += 6.5) f.push({ ...ll(x, (i % 3) - 1), ts: T + 1000 + i * 5000, accuracy: 6, hikeId, teamId, receivedAt: T });
    repo.insertFixes(f);
    repo.insertClockEvent({ teamId, type: 'start', at: T, by: 'auto' });
  }
  repo.insertHit({ teamId: teams[0], checkpointSeq: 0, at: T + 80_000 });
  if (status !== 'concept') repo.setHikeStatus(hikeId, status, T + 3_600_000);
  return { hikeId, teams };
}

async function metApp(fn, { db = openDb(':memory:') } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const clock = { t: T };
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => clock.t });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const post = (p, b, tok) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(b ?? {}) });
  const leiding = (await (await post('/api/auth/leiding', { code: 'L', name: 'Anna', phone: '0612345678' })).json()).token;
  const call = async (method, path, body, tok = leiding) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  const svc = app.locals.deps.voorstelService;
  try { await fn({ app, repo, db, call, post, clock, svc, leiding }); } finally { io.close(); await new Promise((r) => httpServer.close(() => r())); }
}

/** Afgeronde hike via de API (activeren → afronden), daarna wachten op de achtergrondverwerking. */
async function afgerond(ctx) {
  const { repo, call, clock, svc } = ctx;
  const { hikeId, teams } = vulHike(repo);
  ctx.db.prepare('UPDATE teams SET claimed_at = ? WHERE hike_id = ?').run(T - 1000, hikeId);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/activate`)).status, 200);
  clock.t = T + 3_600_000;
  assert.equal((await call('POST', `/api/hikes/${hikeId}/finish`)).status, 200);
  await svc.wachtOpVerwerking();
  return { hikeId, teams };
}

test('afronden → run klaar met voorstellen; het afronden zelf wacht niet op de berekening', () => {
  const db = openDb(':memory:'), repo = createRepo(db);
  const vs = createVoorstelService({ repo, now: () => T + 3_600_000 });
  const hikes = createHikeService({ repo, now: () => T + 3_600_000, voorstelService: vs });
  const { hikeId, teams } = vulHike(repo);
  db.prepare('UPDATE teams SET claimed_at = ?').run(T);
  repo.setHikeStatus(hikeId, 'active', T);
  hikes.finish(hikeId, 'Anna');
  assert.equal(vs.stand(hikeId).status, 'bezig', 'direct na afronden: nog bezig');
  assert.equal(repo.listVoorstellen(hikeId).length, 0);
  return vs.wachtOpVerwerking().then(() => {
    const st = vs.stand(hikeId);
    assert.equal(st.status, 'klaar');
    const l = vs.lijst(hikeId);
    assert.equal(typeof l.run.ms, 'number');
    const a = l.teams.find((t) => t.teamId === teams[0]), b = l.teams.find((t) => t.teamId === teams[1]);
    assert.deepEqual(a.voorstellen.map((v) => v.seq), [1, 2, 3], 'cp 0 heeft al een live hit');
    assert.deepEqual(b.voorstellen.map((v) => v.seq), [0, 1, 2, 3]);
    assert.equal(st.open, 7); assert.deepEqual(st.teamsOpen, teams);
    for (const v of b.voorstellen) {
      assert.equal(v.status, 'open');
      assert.match(v.uitleg, /^kans \d+ %, \d+ locaties rond de passage, dichtstbij \d+(,\d)? m$/);
    }
  });
});

test('twee keer verwerken of opnieuw opstarten (inhalen) geeft geen dubbele voorstellen', () => metApp(async (ctx) => {
  const { svc, repo } = ctx;
  const { hikeId } = await afgerond(ctx);
  const n = repo.listVoorstellen(hikeId).length;
  assert.equal(n, 7);
  assert.equal(svc.verwerk(hikeId), false, 'al klaar: niets te doen');
  assert.equal(repo.listVoorstellen(hikeId).length, n);
  // herstart tijdens het rekenen: run staat nog op bezig, met een half resultaat
  repo.zetVoorstelRun(hikeId, { status: 'bezig', gestartOp: T });
  assert.equal(repo.listVoorstellen(hikeId).length, n);
  const nieuw = createVoorstelService({ repo, now: () => T });
  assert.deepEqual(nieuw.inhalen(), { verwerkt: 1 });
  assert.equal(repo.listVoorstellen(hikeId).length, n);
  assert.equal(nieuw.stand(hikeId).status, 'klaar');
  assert.deepEqual(nieuw.inhalen(), { verwerkt: 0 });
}));

test('migratie: additief; oude afgeronde hikes staan op "overgeslagen" zonder voorstellen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ht-voorstel-'));
  try {
    const file = join(dir, 'oud.db');
    let db = openDb(file);
    let repo = createRepo(db);
    const oud = vulHike(repo, { status: 'finished' });
    const concept = vulHike(repo);
    // terug naar het schema van vóór Taak 6
    db.exec('DROP TABLE voorstellen; DROP TABLE voorstel_run; DROP TABLE IF EXISTS voorstel_zonder; ALTER TABLE hits DROP COLUMN bron;');
    db.close();
    db = openDb(file); repo = createRepo(db);
    const vs = createVoorstelService({ repo, now: () => T });
    assert.equal(vs.stand(oud.hikeId).status, 'overgeslagen');
    assert.equal(vs.stand(concept.hikeId).status, null);
    assert.equal(repo.listHits(oud.teams[0]).length, 1, 'bestaande hits blijven');
    assert.equal(repo.listHits(oud.teams[0])[0].bron, null);
    assert.deepEqual(vs.inhalen(), { verwerkt: 0 });
    assert.equal(repo.listVoorstellen(oud.hikeId).length, 0);
    migrate(db); // idempotent
    assert.equal(vs.stand(oud.hikeId).status, 'overgeslagen');
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('akkoord voegt een hit met bron "voorstel" toe en de stand wordt "gehaald"; weigeren haalt alleen die hit weg', () => metApp(async (ctx) => {
  const { call, repo, svc } = ctx;
  const { hikeId, teams } = await afgerond(ctx);
  const l = (await call('GET', `/api/hikes/${hikeId}/voorstellen`)).body;
  assert.equal(l.run.status, 'klaar');
  const a = l.teams.find((t) => t.teamId === teams[0]);
  const v = a.voorstellen.find((x) => x.seq === 1);
  const resA = async () => (await call('GET', `/api/hikes/${hikeId}/results`)).body;
  const vorige = JSON.stringify(await resA());
  const r = await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'akkoord' });
  assert.equal(r.status, 200);
  const hits = repo.listHits(teams[0]);
  assert.deepEqual(hits.map((h) => [h.checkpointSeq, h.bron]), [[0, null], [1, 'voorstel']]);
  assert.equal(hits[1].at, v.at);
  assert.notEqual(JSON.stringify(await resA()), vorige, 'uitslag verandert');
  // stand: uit de hits op volgorde van tijd → cp 1 is "hit"
  const { statusesFrom } = await import('../server/logic/progress.js');
  const st = statusesFrom({ count: 4, hits: repo.listHits(teams[0]), overrides: repo.listOverrides(teams[0]) });
  assert.deepEqual(st.slice(0, 2), ['hit', 'hit']);
  // dubbel akkoord: geen tweede hit
  assert.equal((await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'akkoord' })).status, 200);
  assert.equal(repo.listHits(teams[0]).length, 2);
  // weigeren na akkoord: alleen de voorstel-hit weg, de live hit blijft
  assert.equal((await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'geweigerd' })).status, 200);
  assert.deepEqual(repo.listHits(teams[0]).map((h) => [h.checkpointSeq, h.bron]), [[0, null]]);
  assert.equal(svc.lijst(hikeId).teams.find((t) => t.teamId === teams[0]).voorstellen.find((x) => x.id === v.id).status, 'geweigerd');
  // ongeldig besluit / onbekend voorstel
  assert.equal((await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'misschien' })).status, 400);
  assert.equal((await call('POST', '/api/voorstellen/99999', { besluit: 'akkoord' })).status, 404);
  // log
  const log = repo.listLog(hikeId).filter((x) => x.action === 'voorstel.besluit');
  assert.deepEqual(log.map((x) => [x.actor, x.detail.besluit, x.detail.seq]), [['Anna', 'akkoord', 1], ['Anna', 'geweigerd', 1]], 'dubbel akkoord logt niets');
  // spoor voor het kaartje
  const sp = await call('GET', `/api/voorstellen/${v.id}/spoor`);
  assert.equal(sp.status, 200);
  assert.equal(sp.body.checkpoint.seq, 1);
  assert.ok(sp.body.fixes.length > 10 && sp.body.fixes.every((f) => Math.abs(f.ts - v.at) <= 120_000));
  assert.deepEqual(Object.keys(sp.body.fixes[0]).sort(), ['accuracy', 'lat', 'lon', 'ts']);
}));

test('"alles ≥ 90 %" neemt alleen kans ≥ 0,9 over en geeft 409 bij een verkeerd aantal', () => metApp(async (ctx) => {
  const { call, repo } = ctx;
  const { hikeId, teams } = await afgerond(ctx);
  // één voorstel kunstmatig onzeker maken
  const laag = repo.listVoorstellen(hikeId).find((v) => v.teamId === teams[1] && v.checkpointSeq === 2);
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.5 WHERE id = ?').run(laag.id);
  const zeker = repo.listVoorstellen(hikeId).filter((v) => v.kans >= 0.9).length;
  assert.equal(zeker, 6);
  const fout = await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven-90`, { verwacht: 5 });
  assert.equal(fout.status, 409);
  assert.equal(repo.listVoorstellen(hikeId).filter((v) => v.status === 'akkoord').length, 0);
  assert.equal((await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven-90`, {})).status, 400);
  const ok = await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven-90`, { verwacht: 6 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.aantal, 6);
  assert.deepEqual(repo.listHits(teams[1]).map((h) => h.checkpointSeq).sort(), [0, 1, 3]);
  assert.equal(repo.listVoorstellen(hikeId).find((v) => v.id === laag.id).status, 'open');
  const st = (await call('GET', `/api/hikes/${hikeId}/voorstellen`)).body;
  assert.equal(st.run.status, 'klaar');
  assert.ok(repo.listLog(hikeId).some((x) => x.action === 'voorstel.alles' && x.detail.aantal === 6));
  // daarna is het aantal 0
  assert.equal((await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven-90`, { verwacht: 6 })).status, 409);
}));

test('patrouille → 403; zonder login → 401', () => metApp(async (ctx) => {
  const { call, repo } = ctx;
  const { hikeId } = vulHike(repo);
  const code = repo.listTeams(hikeId)[1].code;
  const team = (await ctx.post('/api/auth/team', { code, name: 'Piet', phone: '0611111111' }).then((r) => r.json())).token;
  assert.ok(team);
  for (const [m, p, b] of [['GET', `/api/hikes/${hikeId}/voorstellen`], ['GET', '/api/voorstellen/1/spoor'],
    ['POST', '/api/voorstellen/1', { besluit: 'akkoord' }], ['POST', `/api/hikes/${hikeId}/voorstellen/alles-boven-90`, { verwacht: 0 }]]) {
    assert.equal((await call(m, p, b, null)).status, 401, `${m} ${p} zonder login`);
    assert.equal((await call(m, p, b, team)).status, 403, `${m} ${p} als patrouille`);
  }
  assert.equal((await call('GET', '/api/hikes/9999/voorstellen')).status, 404);
}));

test('afgeronde hike blijft alleen-lezen: alleen de voorstel-routes schrijven erin', () => metApp(async (ctx) => {
  const { call, repo } = ctx;
  const { hikeId, teams } = await afgerond(ctx);
  const ids = { hikeId, teamId: teams[0], cpId: repo.listCheckpoints(hikeId)[1].id, correctionId: 1, alertId: 1 };
  for (const [naam, method, path, body, expect = 409, rol = 'leiding'] of WIJZIGENDE_ENDPOINTS) {
    if (rol !== 'leiding' || expect !== 409 || ['correctie verwijderen', 'melding afhandelen'].includes(naam)) continue;
    assert.equal((await call(method, path(ids), body)).status, 409, naam);
  }
  assert.equal(repo.listHits(teams[0]).length, 1);
  const v = repo.listVoorstellen(hikeId)[0];
  assert.equal((await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'akkoord' })).status, 200);
  assert.equal(repo.listHits(teams[0]).length, 2);
  // voorstellen beslissen kan niet bij een hike die (nog) niet afgerond is
  const actief = vulHike(repo);
  const vid = repo.insertVoorstel({ hikeId: actief.hikeId, teamId: actief.teams[1], checkpointSeq: 0, at: T, kans: 0.99, afstandM: 1, locaties: 3 });
  assert.equal((await call('POST', `/api/voorstellen/${vid}`, { besluit: 'akkoord' })).status, 409);
}));

// Ronde 5 Taak 8: terugdraaien = besluit 'open' (akkoord → hit weg; geweigerd → weer open).
test('terugdraaien: besluit "open" zet het voorstel terug en haalt een voorstel-hit weg', () => metApp(async (ctx) => {
  const { call, repo, svc } = ctx;
  const { hikeId, teams } = await afgerond(ctx);
  const v = svc.lijst(hikeId).teams.find((t) => t.teamId === teams[0]).voorstellen.find((x) => x.seq === 1);
  assert.equal((await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'akkoord' })).status, 200);
  const r = await call('POST', `/api/voorstellen/${v.id}`, { besluit: 'open' });
  assert.equal(r.status, 200);
  assert.ok(r.body.stand.open >= 1);
  assert.deepEqual(repo.listHits(teams[0]).map((h) => h.bron), [null]);
  const terug = repo.getVoorstel(v.id);
  assert.equal(terug.status, 'open');
  assert.equal(terug.beslistDoor, null);
  const log = repo.listLog(hikeId).filter((x) => x.action === 'voorstel.besluit').map((x) => x.detail.besluit);
  assert.deepEqual(log, ['akkoord', 'open']);
}));

// Ronde 6 Taak 2 (J13, Q9): instelbare drempel voor "Alles met kans ≥ X % overnemen".
test('drempel 80: kans 0,85 wordt overgenomen, 0,75 niet; buiten 50–99 → 400; verkeerd aantal → 409', () => metApp(async (ctx) => {
  const { call, repo } = ctx;
  const { hikeId } = await afgerond(ctx);
  const alle = repo.listVoorstellen(hikeId);
  const [a, b] = alle;
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.5 WHERE hike_id = ?').run(hikeId);
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.85 WHERE id = ?').run(a.id);
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.75 WHERE id = ?').run(b.id);
  for (const d of [49, 100, 80.5, '80']) {
    const r = await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven`, { drempel: d, verwacht: 1 });
    assert.equal(r.status, 400, `drempel ${d}`);
    assert.equal(r.body.error ?? r.body.message, 'Drempel moet tussen 50 en 99 % liggen');
  }
  assert.equal((await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven`, { drempel: 80, verwacht: 2 })).status, 409);
  const ok = await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven`, { drempel: 80, verwacht: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.aantal, 1);
  const na = repo.listVoorstellen(hikeId);
  assert.equal(na.find((v) => v.id === a.id).status, 'akkoord');
  assert.equal(na.find((v) => v.id === b.id).status, 'open');
}));

test('drempel is een instelling van de hike: bewaren werkt ook na afronden en blijft na herladen staan', () => metApp(async (ctx) => {
  const { call, repo } = ctx;
  const { hikeId } = await afgerond(ctx);
  assert.equal(repo.getHike(hikeId).settings.voorstelDrempel, undefined);
  assert.equal((await call('PUT', `/api/hikes/${hikeId}/voorstellen/drempel`, { drempel: 30 })).status, 400);
  const r = await call('PUT', `/api/hikes/${hikeId}/voorstellen/drempel`, { drempel: 70 });
  assert.equal(r.status, 200);
  assert.equal(r.body.drempel, 70);
  const detail = (await call('GET', `/api/hikes/${hikeId}`)).body;
  assert.equal(detail.hike.settings.voorstelDrempel, 70);
  // zonder drempel in de body gebruikt de route de opgeslagen drempel
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.5 WHERE hike_id = ?').run(hikeId);
  const v = repo.listVoorstellen(hikeId)[0];
  ctx.db.prepare('UPDATE voorstellen SET kans = 0.72 WHERE id = ?').run(v.id);
  const ok = await call('POST', `/api/hikes/${hikeId}/voorstellen/alles-boven`, { verwacht: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.aantal, 1);
}));

test('voorstelDrempel via de gewone instellingen: 50–99, geheel getal', async () => {
  const { validateSettings } = await import('../server/services/hikeService.js');
  assert.deepEqual(validateSettings({ voorstelDrempel: 95 }), { voorstelDrempel: 95 });
  assert.throws(() => validateSettings({ voorstelDrempel: 100 }));
  assert.throws(() => validateSettings({ voorstelDrempel: 49 }));
  assert.throws(() => validateSettings({ voorstelDrempel: 90.5 }));
});
