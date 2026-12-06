import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { OverpassError } from '../server/geo/osm.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/junctions/rechtdoor_T.json', import.meta.url), 'utf8'));
const gpx = (pts) => '﻿\n<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><name>T</name><trkseg>'
  + pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"></trkpt>`).join('') + '</trkseg></trk></gpx>';

let events = [];
async function withServer(fn, { overpass } = {}) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const queries = [];
  const fetchOverpass = overpass ?? (async (q) => { queries.push(q); return fixture.overpass; });
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass, now: () => 1000 });
  events = [];
  const rt = app.locals.deps.realtime, emit = rt.emitCompute;
  rt.emitCompute = (h, e) => { events.push(e); emit?.(h, e); };
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const call = async (method, path, body, type = 'application/json') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': type, authorization: `Bearer ${login.token}` },
      body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: r.status, body: json };
  };
  try { await fn({ base, call, repo, queries, deps: app.locals.deps }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}
/** Ronde 2 Taak 1: compute is een achtergrondtaak → 202 { job }, daarna GET tot klaar/mislukt. */
const compute = async (call, id) => {
  const start = await call('POST', `/api/hikes/${id}/checkpoints/compute`);
  if (start.status !== 202) return start;
  const seen = [start.body.job];
  for (let i = 0; i < 200; i++) {
    const g = await call('GET', `/api/hikes/${id}/checkpoints/compute`);
    seen.push(g.body);
    if (g.body.state !== 'bezig') return { status: 200, body: g.body, seen };
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('compute bleef bezig');
};
const newHike = async (call) => (await call('POST', '/api/hikes', { name: 'Abcoude' })).body.id;
const seqsOk = (cps) => {
  cps.forEach((c, i) => assert.equal(c.seq, i));
  for (let i = 1; i < cps.length; i++) assert.ok(cps[i].routeDistanceM >= cps[i - 1].routeDistanceM);
};

test('requires leiding', () => withServer(async ({ base }) => {
  assert.equal((await fetch(base + '/api/hikes/1/checkpoints/compute', { method: 'POST' })).status, 401);
  assert.equal((await fetch(base + '/api/checkpoints/1', { method: 'DELETE' })).status, 401);
}));

test('full flow upload -> compute -> add/patch/delete with renumbering', () => withServer(async ({ call, repo, queries }) => {
  const id = await newHike(call);
  assert.equal((await compute(call, id)).status, 400);
  const up = await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  assert.equal(up.status, 200);
  assert.equal(up.body.points, 5);
  assert.ok(Math.abs(up.body.lengthM - 200) < 2);
  const comp = await compute(call, id);
  assert.equal(comp.body.state, 'klaar'); assert.equal(comp.body.count, 1);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /way/);
  let cps = repo.listCheckpoints(id);
  assert.equal(cps.length, 1); assert.equal(cps[0].osmNodeId, 2); seqsOk(cps);

  // handmatig toevoegen vóór de bestaande (begin van de route)
  const add = await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27001, lon: 4.9688 });
  assert.equal(add.status, 200);
  cps = repo.listCheckpoints(id);
  assert.equal(cps.length, 2); seqsOk(cps);
  assert.equal(cps[0].source, 'manual'); assert.equal(cps[0].id, add.body.id);
  assert.equal(cps[1].osmNodeId, 2);

  // snap: klik 5 m naast node 3 (einde) -> osm-node 3
  const snap = await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27004, lon: 4.97146, snap: true });
  const s = repo.getCheckpoint(snap.body.id);
  assert.equal(s.source, 'osm-node'); assert.equal(s.osmNodeId, 3); assert.equal(s.lon, 4.971469619);
  cps = repo.listCheckpoints(id); assert.equal(cps.length, 3); seqsOk(cps); assert.equal(cps[2].id, s.id);

  // snap ver weg van elke node -> manual op klikpunt
  const far = await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.9707, snap: true });
  assert.equal(repo.getCheckpoint(far.body.id).source, 'manual');
  seqsOk(repo.listCheckpoints(id));

  // verplaats het eerste naar het einde
  assert.equal((await call('PATCH', `/api/checkpoints/${add.body.id}`, { lat: 52.27, lon: 4.9714 })).status, 200);
  cps = repo.listCheckpoints(id); seqsOk(cps); assert.equal(cps.at(-2).id, add.body.id);

  assert.equal((await call('DELETE', `/api/checkpoints/${cps[0].id}`)).status, 200);
  cps = repo.listCheckpoints(id); assert.equal(cps.length, 3); seqsOk(cps);

  assert.equal((await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 'x', lon: 1 })).status, 400);
  assert.equal((await call('PATCH', '/api/checkpoints/9999', { lat: 52, lon: 4 })).status, 404);

  // nieuwe route wist checkpoints
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'text/xml');
  assert.equal(repo.listCheckpoints(id).length, 0);
}));

test('invalid gpx -> 400, too large -> 413', () => withServer(async ({ call }) => {
  const id = await newHike(call);
  const bad = await call('POST', `/api/hikes/${id}/gpx`, '<html></html>', 'application/gpx+xml');
  assert.equal(bad.status, 400); assert.equal(bad.body.error, 'Ongeldig GPX-bestand');
  const big = await call('POST', `/api/hikes/${id}/gpx`, 'x'.repeat(6 * 1024 * 1024), 'application/gpx+xml');
  assert.equal(big.status, 413); assert.equal(big.body.error, 'Bestand is te groot (max. 5 MB)');
}));

test('mutations outside concept -> 409', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  await compute(call, id);
  await call('POST', `/api/hikes/${id}/teams`, { name: 'Rood', color: 'rood' });
  assert.equal((await call('POST', `/api/hikes/${id}/activate`)).status, 200);
  const cp = repo.listCheckpoints(id)[0];
  const msg = 'Checkpoints kunnen alleen in concept worden aangepast';
  for (const r of [
    await call('POST', `/api/hikes/${id}/checkpoints/compute`),
    await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.97 }),
    await call('PATCH', `/api/checkpoints/${cp.id}`, { lat: 52.27, lon: 4.97 }),
    await call('DELETE', `/api/checkpoints/${cp.id}`),
  ]) { assert.equal(r.status, 409); assert.equal(r.body.error, msg); }
  const g = await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  assert.equal(g.status, 409); assert.equal(g.body.error, 'Route kan alleen in concept worden aangepast');
}));

test('Ronde 2 T1: overpass overbelast -> mislukt met begrijpelijke oorzaak', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  const r = await compute(call, id);
  assert.equal(r.body.state, 'mislukt'); assert.equal(r.body.kind, 'overbelast');
  assert.equal(r.body.message, 'De kaartserver is overbelast. Probeer het over een paar minuten opnieuw.');
  assert.equal(repo.listCheckpoints(id).length, 0);
}, { overpass: async () => { throw new OverpassError('overbelast', 'x: HTTP 502'); } }));

test('Ronde 2 T1: storing -> melding met handmatig zetten', () => withServer(async ({ call }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  const r = await compute(call, id);
  assert.equal(r.body.message, 'De kaartservers hebben een storing. Probeer het later opnieuw of zet de kruispunten met de hand.');
}, { overpass: async () => { throw new OverpassError('storing', 'runtime error'); } }));

test('Ronde 2 T1: voortgang loopt stappen in volgorde, procent daalt nooit; poging/aftelling zichtbaar', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  const r = await compute(call, id);
  const STAPPEN = ['kaartdata', 'wegen', 'kruispunten', 'opslaan'];
  const all = [...r.seen, ...events];
  for (const s of all) assert.deepEqual(s.stappen, STAPPEN);
  for (const list of [r.seen, events]) {
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i].procent >= list[i - 1].procent, 'procent daalt nooit');
      assert.ok(STAPPEN.indexOf(list[i].stap) >= STAPPEN.indexOf(list[i - 1].stap), 'stappen in volgorde');
    }
  }
  assert.deepEqual([...new Set(events.map((e) => e.stap))], STAPPEN);
  assert.ok(events.some((e) => e.attempt === 2 && e.maxAttempts === 4 && /poging 2 van 4/.test(e.message)));
  assert.ok(events.some((e) => e.wachtTot != null), 'aftelling tussen pogingen');
  assert.equal(r.body.procent, 100); assert.equal(repo.listCheckpoints(id).length, 1);
}, { overpass: async (q, o) => {
  o?.onAttempt?.(1, 4); o?.onWait?.(10_000, 2); o?.onAttempt?.(2, 4);
  return fixture.overpass;
} }));

test('Ronde 2 T1: kruispunten + wegennet samen één Overpass-aanvraag; kopie met dezelfde route nul', () => withServer(async ({ call, queries, deps }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  await compute(call, id);
  assert.ok(await deps.walkGraph.ensure(id), 'wegennet uit dezelfde data');
  assert.equal(queries.length, 1);
  const copy = (await call('POST', '/api/hikes', { name: 'Kopie', copyFrom: id })).body.id;
  assert.equal((await compute(call, copy)).body.state, 'klaar');
  assert.ok(await deps.walkGraph.ensure(copy));
  assert.equal(queries.length, 1, 'kopie: nul aanvragen');
}));

// Heen-en-terug (start = finish): 0 -> ~300 m oost -> terug.
const outBack = [4.96, 4.9622, 4.9644, 4.9622, 4.96].map((lon) => ({ lat: 52.27, lon }));

test('passage-aware projection on an out-and-back loop', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  assert.equal((await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.961 })).body.error, 'Upload eerst een route');
  const up = await call('POST', `/api/hikes/${id}/gpx`, gpx(outBack), 'application/gpx+xml');
  const L = up.body.lengthM;
  const turn = (await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.9644 })).body.id;
  const out = (await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.9611 })).body.id;
  assert.ok(repo.getCheckpoint(out).routeDistanceM < L / 2, 'zonder hint: vroegste passage');
  // finish van de rondroute -> laatste seq
  const fin = (await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.96 })).body.id;
  let cps = repo.listCheckpoints(id); seqsOk(cps);
  assert.equal(cps.at(-1).id, fin); assert.ok(Math.abs(cps.at(-1).routeDistanceM - L) < 0.5);
  // afterSeq: terugweg
  const turnSeq = repo.getCheckpoint(turn).seq;
  const back = (await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.9611, afterSeq: turnSeq })).body.id;
  const bd = repo.getCheckpoint(back).routeDistanceM;
  assert.ok(bd > L / 2 && bd < L - 10, `terugpassage ${bd}`);
  cps = repo.listCheckpoints(id); seqsOk(cps);
  assert.equal(cps.findIndex((c) => c.id === back), cps.findIndex((c) => c.id === fin) - 1);
  // 1 m verslepen -> blijft op de terugpassage
  await call('PATCH', `/api/checkpoints/${back}`, { lat: 52.27, lon: 4.96111 });
  assert.ok(repo.getCheckpoint(back).routeDistanceM > L / 2);
  seqsOk(repo.listCheckpoints(id));
  assert.equal((await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27, lon: 4.961, afterSeq: 99 })).status, 400);
}));

let logged = [];
test('Ronde 2 T1 (fix): onverwachte fout → algemene melding en serverlog', async (t) => {
  const orig = console.error;
  console.error = (...a) => logged.push(a);
  t.after(() => { console.error = orig; });
  await withServer(async ({ call }) => {
    const id = await newHike(call);
    await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
    const r = await compute(call, id);
    assert.equal(r.body.state, 'mislukt');
    assert.equal(r.body.message, 'Er ging iets mis bij het berekenen. Probeer het opnieuw of zet de kruispunten met de hand.');
    assert.ok(logged.some((a) => a[0] === 'Kruispunten berekenen hike' && a[2] instanceof Error));
  }, { overpass: async () => ({ elements: 5 }) });
});

let raceRepo = null, raceHike = null;
test('compute: route changed during Overpass fetch -> 409', () => withServer(async ({ call, repo }) => {
  raceRepo = repo;
  raceHike = await newHike(call);
  await call('POST', `/api/hikes/${raceHike}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  const r = await compute(call, raceHike);
  assert.equal(r.body.state, 'mislukt'); assert.equal(r.body.message, 'Route is intussen gewijzigd, bereken opnieuw');
  assert.equal(repo.listCheckpoints(raceHike).length, 0);
}, { overpass: async () => { raceRepo.setRoute(raceHike, outBack, 600); return fixture.overpass; } }));

test('dense route: one candidate per passage', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  const pts = Array.from({ length: 101 }, (_, i) => ({ lat: 52.27, lon: 4.96 + i * 0.00005 })); // ~3.4 m
  await call('POST', `/api/hikes/${id}/gpx`, gpx(pts), 'application/gpx+xml');
  const step = repo.getHike(id).routeLengthM / 100;
  const cp = (await call('POST', `/api/hikes/${id}/checkpoints`, { lat: 52.27005, lon: 4.96 + 50.5 * 0.00005 })).body.id;
  const d0 = repo.getCheckpoint(cp).routeDistanceM;
  assert.ok(Math.abs(d0 - 50.5 * step) < 0.5, `d0 ${d0}`);
  await call('PATCH', `/api/checkpoints/${cp}`, { lat: 52.27005, lon: 4.96 + 53.5 * 0.00005 });
  const d1 = repo.getCheckpoint(cp).routeDistanceM;
  assert.ok(Math.abs(d1 - d0 - 3 * step) < 0.5, `d1 ${d1}`);
}));

test('Uitbreiding Taak 12: techniqueLabel zetten/wissen; eerste checkpoint of ongeldig -> 400; instelling techniqueMarkers', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  for (const p of [fixture.route[1], fixture.route[2], fixture.route[3]]) {
    assert.equal((await call('POST', `/api/hikes/${id}/checkpoints`, { lat: p.lat, lon: p.lon })).status, 200);
  }
  const [first, , last] = repo.listCheckpoints(id);
  assert.equal(first.techniqueLabel, null);
  const r0 = await call('PATCH', `/api/checkpoints/${first.id}`, { techniqueLabel: 'Kompasroute' });
  assert.equal(r0.status, 400);
  assert.match(r0.body.error, /eerste checkpoint/);
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { techniqueLabel: '   ' })).status, 400);
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { techniqueLabel: 'x'.repeat(41) })).status, 400);
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { techniqueLabel: 5 })).status, 400);
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { techniqueLabel: '  Kompasroute ' })).status, 200);
  const cps = repo.listCheckpoints(id);
  assert.equal(cps[2].techniqueLabel, 'Kompasroute');
  assert.equal(cps[2].lat, last.lat, 'alleen label: positie ongewijzigd');
  // Verplaatsen behoudt het label; detail-API geeft het mee.
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { lat: last.lat, lon: last.lon })).status, 200);
  assert.equal((await call('GET', `/api/hikes/${id}`)).body.checkpoints[2].techniqueLabel, 'Kompasroute');
  // Kopie van de hike neemt het label over.
  const copy = (await call('POST', '/api/hikes', { name: 'Kopie', copyFrom: id })).body.id;
  assert.equal(repo.listCheckpoints(copy)[2].techniqueLabel, 'Kompasroute');
  assert.equal((await call('PATCH', `/api/checkpoints/${last.id}`, { techniqueLabel: null })).status, 200);
  assert.equal(repo.listCheckpoints(id)[2].techniqueLabel, null);

  // Hike-instelling (standaard uit), alleen boolean.
  assert.equal(repo.getHike(id).settings.techniqueMarkers, false);
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { techniqueMarkers: 'ja' } })).status, 400);
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { techniqueMarkers: true } })).status, 200);
  assert.equal(repo.getHike(id).settings.techniqueMarkers, true);
}));

test('Uitbreiding Taak 12 (fix): label wordt gewist als renumber het checkpoint eerste maakt; lat/lon + label samen', () => withServer(async ({ call, repo }) => {
  const id = await newHike(call);
  await call('POST', `/api/hikes/${id}/gpx`, gpx(fixture.route), 'application/gpx+xml');
  for (const p of [fixture.route[1], fixture.route[3]]) await call('POST', `/api/hikes/${id}/checkpoints`, { lat: p.lat, lon: p.lon });
  let [a, b] = repo.listCheckpoints(id);
  // verplaatsen + label in één PATCH: beide toegepast
  const r = await call('PATCH', `/api/checkpoints/${b.id}`, { lat: fixture.route[2].lat, lon: fixture.route[2].lon, techniqueLabel: 'Kompas' });
  assert.equal(r.status, 200);
  b = repo.getCheckpoint(b.id);
  assert.equal(b.techniqueLabel, 'Kompas'); assert.equal(b.lon, fixture.route[2].lon);
  assert.equal((await call('PATCH', `/api/checkpoints/${b.id}`, { lat: 1, lon: 1, techniqueLabel: '' })).status, 400);
  // eerste verwijderen → gelabeld checkpoint wordt seq 0 → label gewist
  assert.equal((await call('DELETE', `/api/checkpoints/${a.id}`)).status, 200);
  const [only] = repo.listCheckpoints(id);
  assert.equal(only.seq, 0); assert.equal(only.techniqueLabel, null);
}));

test('Na ronde 3: instelling gpsAdaptief — ontbreekt (uit), alleen boolean, aan en weer uit, ook bij een actieve hike', () => withServer(async ({ call, repo }) => {
  // Ronde 4 Taak 12: opslaan van gpsAdaptief kan alleen met HT_GPS_ADAPTIEF=1.
  const oudeVlag = process.env.HT_GPS_ADAPTIEF; process.env.HT_GPS_ADAPTIEF = '1';
  try {
  const id = await newHike(call);
  assert.equal(repo.getHike(id).settings.gpsAdaptief, undefined);
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: 'ja' } })).status, 400);
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: true } })).status, 200);
  assert.equal(repo.getHike(id).settings.gpsAdaptief, true);
  repo.setHikeStatus(id, 'active');
  assert.equal((await call('PATCH', `/api/hikes/${id}`, { settings: { gpsAdaptief: false } })).status, 200);
  assert.equal(repo.getHike(id).settings.gpsAdaptief, false);
  } finally { if (oudeVlag === undefined) delete process.env.HT_GPS_ADAPTIEF; else process.env.HT_GPS_ADAPTIEF = oudeVlag; }
}));
