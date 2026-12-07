import { test } from 'node:test';
import { teamDistanceM } from '../server/logic/distance.js';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { parseGpx } from '../server/geo/gpx.js';
import { routeBbox } from '../server/geo/osm.js';
import { GRAPH_BUFFER_M } from '../server/services/walkGraph.js';
import { formatDuration, buildCsv, buildTeamGpx, decimateFixes, statusTimeline, CSV_HEADER, pauzeBijPostenMs } from '../server/services/export.js';

const HEADER = 'Plaats;Team;Kleur;Gemeten tijd;Correcties;Eindtijd;Gehaald;Overgeslagen goedgekeurd;Overgeslagen open;Afgekeurd;Gemist;Wacht op post;afstand_m;Controle;Pauze bij posten';

test('formatDuration', () => {
  assert.equal(formatDuration(5263000), '1:27:43');
  assert.equal(formatDuration(0), '0:00:00');
  assert.equal(formatDuration(-120000), '-0:02:00');
  assert.equal(formatDuration(1999), '0:00:01');
  assert.equal(formatDuration(-1999), '-0:00:01');
});

test('decimateFixes keeps max 1 per 5 s', () => {
  const fixes = Array.from({ length: 20 }, (_, i) => ({ lat: 52, lon: 4, ts: i * 1000 }));
  assert.deepEqual(decimateFixes(fixes, 5000).map((f) => f.ts), [0, 5000, 10000, 15000, 19000]);
});

test('buildCsv: BOM, header, ; separator, CRLF, escaping', () => {
  assert.equal(CSV_HEADER, HEADER);
  const csv = buildCsv([
    { name: 'B;x', color: 'geel', rank: null, clock: { elapsedMs: 0 }, corrections: [], totalMs: 0,
      counts: { hit: 0, skipped_approved: 0, skipped_open: 0, rejected: 0, pending: 3 }, distanceM: 0 },
    { name: 'A', color: 'rood', rank: 1, clock: { elapsedMs: 5263000 }, corrections: [{ deltaMs: 120000 }], totalMs: 5383000,
      counts: { hit: 2, skipped_approved: 1, skipped_open: 0, rejected: 0, pending: 0 }, distanceM: 3413 },
  ]);
  assert.ok(csv.startsWith('﻿' + HEADER + '\r\n'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[1], '1;A;rood;1:27:43;+0:02:00;1:29:43;2;1;0;0;0;0;3413;;0');
  assert.equal(lines[2], ';"B;x";geel;0:00:00;0:00:00;0:00:00;0;0;0;0;3;0;0;;0');
});

// Ronde 5 Taak 8: kolom "Controle".
test('buildCsv: kolom Controle — open voorstellen, wordt berekend, of leeg', () => {
  const t = (name, rank, openVoorstellen) => ({ name, color: 'rood', rank, clock: { elapsedMs: 0 }, corrections: [], totalMs: 0,
    counts: { hit: 0, skipped_approved: 0, skipped_open: 0, rejected: 0, pending: 0 }, distanceM: 0, openVoorstellen });
  const regels = (csv) => csv.slice(1).split('\r\n').slice(1, -1).map((l) => l.split(';').at(-2));
  assert.deepEqual(regels(buildCsv([t('A', 1, 2), t('B', 2, 0), t('C', 3)])), ['open voorstellen: 2', '', '']);
  assert.deepEqual(regels(buildCsv([t('A', 1, 0), t('B', 2)], { bezig: true })), ['wordt berekend', 'wordt berekend']);
});

test('buildTeamGpx: trkpt count and parseable', () => {
  const fixes = [0, 1, 2].map((i) => ({ lat: 52 + i / 1000, lon: 4.9, ts: 1_700_000_000_000 + i * 1000 }));
  const gpx = buildTeamGpx({ name: 'R&D <x>' }, fixes);
  assert.ok(gpx.startsWith('<?xml'));
  assert.equal(gpx.match(/<trkpt/g).length, 3);
  assert.doesNotThrow(() => parseGpx(gpx));
});

async function withServer(fn) {
  const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
  const db = openDb(':memory:');
  const { app, httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}), now: () => 10_000_000 });
  const repo = createRepo(db);
  await new Promise((r) => httpServer.listen(0, r));
  const base = `http://localhost:${httpServer.address().port}`;
  const login = await (await fetch(base + '/api/auth/leiding', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'L', name: 'Anna', phone: '0612345678' }) })).json();
  const get = (path) => fetch(base + path, { headers: { authorization: `Bearer ${login.token}` } });
  const hikeId = repo.createHike({ name: 'Hike Abcoude!' });
  repo.replaceCheckpoints(hikeId, [0, 1].map((seq) => ({ seq, lat: 52 + seq / 1000, lon: 4.9, routeDistanceM: seq * 100 })));
  const t1 = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const t2 = repo.createTeam({ hikeId, name: 'Geel', color: 'geel', code: 'BBBBBB' });
  const t3 = repo.createTeam({ hikeId, name: 'Blauw', color: 'blauw', code: 'CCCCCC' });
  const t4 = repo.createTeam({ hikeId, name: 'Groen', color: 'groen', code: 'DDDDDD' });
  const clock = (team, start, stop) => { repo.insertClockEvent({ teamId: team, type: 'start', at: start }); repo.insertClockEvent({ teamId: team, type: 'stop', at: stop }); };
  clock(t1, 0, 3_000_000); clock(t2, 0, 2_000_000);
  repo.insertCorrection({ teamId: t2, deltaMs: 1_500_000, at: 1 }); // t2 total 3.5M > t1 3M
  repo.insertHit({ teamId: t1, checkpointSeq: 0, at: 100 });
  repo.insertHit({ teamId: t2, checkpointSeq: 0, at: 150 });
  repo.setOverride({ teamId: t2, checkpointSeq: 1, status: 'rejected', at: 900 });
  repo.insertFixes([{ hikeId, teamId: t2, lat: 52, lon: 4.9, accuracy: 10, ts: 0, receivedAt: 1 }, { hikeId, teamId: t2, lat: 52, lon: 4.9, accuracy: 80, ts: 9000, receivedAt: 1 }, { hikeId, teamId: t3, lat: 52, lon: 4.9, accuracy: null, ts: 0, receivedAt: 1 }]);
  repo.insertFixes(Array.from({ length: 12 }, (_, i) => ({ hikeId, teamId: t1, lat: 52, lon: 4.9, accuracy: 5, ts: i * 1000, receivedAt: 1 })));
  // Uitbreiding Taak 14: Groen (t4) loopt 495 m noordwaarts (geen klok → alle fixes tellen).
  repo.insertFixes(Array.from({ length: 100 }, (_, i) => ({ hikeId, teamId: t4, lat: 52 + (i * 5) / 111_195, lon: 4.9, accuracy: 5, ts: 100_000 + i * 4000, receivedAt: 1 })));
  try { await fn({ base, get, repo, hikeId, t1, t2, t3, t4 }); } finally {
    io.close(); await new Promise((r) => httpServer.close(() => r()));
  }
}

test('API requires leiding', () => withServer(async ({ base, hikeId, t1 }) => {
  assert.equal((await fetch(`${base}/api/hikes/${hikeId}/results`)).status, 401);
  assert.equal((await fetch(`${base}/api/teams/${t1}/track.gpx`)).status, 401);
}));

test('results: rank by totalMs, counts, unknown 404', () => withServer(async ({ get, repo, hikeId, t1, t2, t3, t4 }) => {
  const r = await get(`/api/hikes/${hikeId}/results`);
  assert.equal(r.status, 200);
  const b = await r.json();
  const by = Object.fromEntries(b.teams.map((t) => [t.id, t]));
  assert.equal(by[t1].rank, 1); assert.equal(by[t2].rank, 2); assert.equal(by[t3].rank, null);
  assert.equal(by[t2].totalMs, 3_500_000);
  assert.equal(by[t1].counts.hit, 1); assert.equal(by[t1].counts.pending, 1);
  assert.equal(by[t3].counts.pending, 2);
  for (const t of b.teams) {
    if (t.statusTimeline.length) assert.deepEqual(t.statusTimeline.at(-1).statuses, t.statuses);
  }
  assert.deepEqual(by[t1].statusTimeline, [{ at: 100, statuses: ['hit', 'pending'] }]);
  assert.deepEqual(by[t2].statusTimeline, [{ at: 150, statuses: ['hit', 'pending'] }, { at: 900, statuses: ['hit', 'rejected'] }]);
  assert.deepEqual(by[t3].statusTimeline, []);
  // Uitbreiding Taak 14: gelopen afstand per team (t1 staat stil, t4 loopt ~495 m).
  assert.equal(by[t1].distanceM, 0);
  assert.ok(by[t4].distanceM >= 470 && by[t4].distanceM <= 500, String(by[t4].distanceM));
  assert.equal(by[t4].distanceM, teamDistanceM(repo.listFixes({ hikeId, teamId: t4 }), repo.listClockEvents(t4), repo.getHike(hikeId).settings, 10_000_000));
  assert.ok(Array.isArray(b.alerts) && Array.isArray(b.log) && b.hike.id === hikeId && b.checkpoints.length === 2);
  assert.equal((await get('/api/hikes/999/results')).status, 404);
  assert.equal((await get('/api/teams/999/track.gpx')).status, 404);
}));

// Uitbreiding Taak 16: wegennet = rechte weg langs lon 4.9 (knopen elke ~50 m) onder het spoor van Groen (t4).
function storeStraightGraph(repo, hikeId) {
  const route = [{ lat: 52, lon: 4.9 }, { lat: 52.006, lon: 4.9 }];
  repo.setRoute(hikeId, route, 667);
  const nodes = Array.from({ length: 14 }, (_, i) => [52 - 0.0005 + i * 0.0005, 4.9]);
  const edges = nodes.slice(1).map((_, i) => [i, i + 1, 55.6]);
  const bbox = JSON.stringify(routeBbox(route, GRAPH_BUFFER_M));
  repo.setHikeGraph(hikeId, JSON.stringify({ nodes, edges }), bbox, 1);
}

test('Taak 16: zonder wegennet distanceSource gps (Taak 14-waarde), met wegennet gematcht (weg)', () => withServer(async ({ get, repo, hikeId, t4 }) => {
  const r1 = await (await get(`/api/hikes/${hikeId}/results`)).json();
  const g1 = r1.teams.find((t) => t.id === t4);
  assert.equal(g1.distanceSource, 'gps');
  const live1 = await (await get(`/api/hikes/${hikeId}/live`)).json();
  assert.equal(live1.teams.find((t) => t.id === t4).distanceSource, 'gps');
  storeStraightGraph(repo, hikeId);
  const r2 = await (await get(`/api/hikes/${hikeId}/results`)).json();
  const g2 = r2.teams.find((t) => t.id === t4);
  assert.equal(g2.distanceSource, 'weg');
  assert.ok(g2.distanceM >= 480 && g2.distanceM <= 510, String(g2.distanceM));
  const live2 = await (await get(`/api/hikes/${hikeId}/live`)).json();
  assert.deepEqual(live2.teams.find((t) => t.id === t4).distanceSource, 'weg');
}));

test('Taak 16: /tracks?matched=1 geeft het spoor over de weg (of null zonder wegennet)', () => withServer(async ({ get, repo, hikeId, t4 }) => {
  const plain = await (await get(`/api/hikes/${hikeId}/tracks`)).json();
  assert.equal(plain.teams[0].matched, undefined);
  const none = await (await get(`/api/hikes/${hikeId}/tracks?matched=1`)).json();
  assert.equal(none.teams.find((t) => t.id === t4).matched, null);
  storeStraightGraph(repo, hikeId);
  const b = await (await get(`/api/hikes/${hikeId}/tracks?matched=1`)).json();
  const m = b.teams.find((t) => t.id === t4).matched;
  assert.ok(m.path.length >= 2 && m.path.every((q) => q[1] === 4.9), 'pad ligt op de weg');
  assert.deepEqual(m.bridges, []);
  assert.ok(m.distanceM >= 480 && m.distanceM <= 510);
  assert.ok(b.teams.find((t) => t.id === t4).fixes.length > 0); // ruwe punten blijven voor de schakelaar "GPS-punten"
  // Ronde 2 Taak 15: afstand over de weg uit → geen spoor over de weg, ook al is er een wegennet.
  repo.updateHike(hikeId, { settings: { afstandOverWeg: false } });
  const uit = await (await get(`/api/hikes/${hikeId}/tracks?matched=1`)).json();
  assert.equal(uit.teams.find((t) => t.id === t4).matched, null);
}));

test('tracks decimated', () => withServer(async ({ get, hikeId, t1 }) => {
  const b = await (await get(`/api/hikes/${hikeId}/tracks`)).json();
  const t = b.teams.find((x) => x.id === t1);
  assert.deepEqual(t.fixes.map((f) => f[2]), [0, 5000, 10000, 11000]);
  assert.equal(t.fixes[0].length, 3);
}));

test('export.csv', () => withServer(async ({ get, hikeId }) => {
  const r = await get(`/api/hikes/${hikeId}/export.csv`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/csv; charset=utf-8/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="hike-abcoude\.csv"/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = buf.toString('utf8').slice(1).split('\r\n');
  assert.equal(lines[0], HEADER);
  assert.match(lines[1], /^1;Rood;rood;0:50:00;0:00:00;0:50:00;1;0;0;0;1;0;0;;0$/);
  assert.match(lines[2], /^2;Geel;/);
  assert.match(lines[3], /^;Blauw;/);
}));

test('track.gpx', () => withServer(async ({ get, t1 }) => {
  const r = await get(`/api/teams/${t1}/track.gpx`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/gpx\+xml/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="rood\.gpx"/);
  const gpx = await r.text();
  assert.equal(gpx.match(/<trkpt/g).length, 12);
  assert.doesNotThrow(() => parseGpx(gpx));
}));

test('decimateFixes always keeps the last fix', () => {
  const fixes = [0, 1000, 2000, 6000, 7000].map((ts) => ({ ts }));
  assert.deepEqual(decimateFixes(fixes, 5000).map((f) => f.ts), [0, 6000, 7000]);
  assert.deepEqual(decimateFixes([], 5000), []);
  assert.deepEqual(decimateFixes([{ ts: 3 }], 5000).map((f) => f.ts), [3]);
});

test('csv: sub-second correction sign-free, formula injection guard', () => {
  const base = { clock: { elapsedMs: 1000 }, totalMs: 1000, counts: { hit: 0, skipped_approved: 0, skipped_open: 0, rejected: 0, pending: 0 } };
  const csv = buildCsv([
    { ...base, rank: 1, name: '=SUM(A1)', color: 'rood', corrections: [{ deltaMs: 400 }] },
    { ...base, rank: 2, name: '-x', color: 'geel', corrections: [{ deltaMs: -400 }] },
    { ...base, rank: 3, name: 'Normaal', color: 'blauw', corrections: [] },
  ]);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[1].split(';')[1], "'=SUM(A1)");
  assert.equal(lines[1].split(';')[4], '0:00:00');
  assert.equal(lines[2].split(';')[1], "'-x");
  assert.equal(lines[2].split(';')[4], '0:00:00');
  assert.equal(lines[3].split(';')[1], 'Normaal');
});

test('tracks skip fixes with accuracy > maxAccuracyM', () => withServer(async ({ get, hikeId, t2 }) => {
  const b = await (await get(`/api/hikes/${hikeId}/tracks`)).json();
  const t = b.teams.find((x) => x.id === t2);
  assert.deepEqual(t.fixes.map((f) => f[2]), [0]);
}));

test('tracks keep fixes without accuracy', () => withServer(async ({ get, hikeId, t3 }) => {
  const b = await (await get(`/api/hikes/${hikeId}/tracks`)).json();
  assert.equal(b.teams.find((x) => x.id === t3).fixes.length, 1);
}));

test('track.gpx skips fixes with accuracy > maxAccuracyM, keeps null accuracy', () => withServer(async ({ get, t2, t3 }) => {
  const g2 = await (await get(`/api/teams/${t2}/track.gpx`)).text();
  assert.equal(g2.match(/<trkpt/g).length, 1);
  const g3 = await (await get(`/api/teams/${t3}/track.gpx`)).text();
  assert.equal(g3.match(/<trkpt/g).length, 1);
}));

// Uitbreiding Taak 13: statustijdlijn voor de archiefschuifbalk.
test('statusTimeline: één entry per hitmoment, oplopend; laatste = eindstand', () => {
  const hits = [{ id: 2, checkpointSeq: 1, at: 200 }, { id: 1, checkpointSeq: 0, at: 100 }, { id: 3, checkpointSeq: 2, at: 300 }];
  const tl = statusTimeline({ checkpointCount: 4, hits, overrides: [] });
  assert.deepEqual(tl.map((e) => e.at), [100, 200, 300]);
  assert.deepEqual(tl[0].statuses, ['hit', 'pending', 'pending', 'pending']);
  assert.deepEqual(tl[1].statuses, ['hit', 'hit', 'pending', 'pending']);
  assert.deepEqual(tl[2].statuses, ['hit', 'hit', 'hit', 'pending']);
});

test('statusTimeline: late override zit in de laatste entry; zelfde moment klapt samen', () => {
  const hits = [{ id: 1, checkpointSeq: 0, at: 100 }, { id: 2, checkpointSeq: 2, at: 200 }];
  const overrides = [{ checkpointSeq: 3, status: 'hit', at: 900 }, { checkpointSeq: 1, status: 'skipped_approved', at: 200 }];
  const tl = statusTimeline({ checkpointCount: 4, hits, overrides });
  assert.deepEqual(tl.map((e) => e.at), [100, 200, 900]);
  assert.deepEqual(tl[1].statuses, ['hit', 'skipped_approved', 'hit', 'pending']);
  assert.deepEqual(tl[2].statuses, ['hit', 'skipped_approved', 'hit', 'hit']);
  assert.deepEqual(statusTimeline({ checkpointCount: 2, hits: [], overrides: [] }), []);
});

// Ronde 6 Taak 7 (J12): kolom "Pauze bij posten" in minuten.
test('pauzeBijPostenMs en CSV-kolom Pauze bij posten', () => {
  const ev = [{ type: 'start', at: 0, by: 'auto' }, { type: 'pause', at: 1000, by: 'post:4' }, { type: 'resume', at: 1000 + 7 * 60_000, by: 'post:4' },
    { type: 'pause', at: 9 * 60_000, by: 'Anna' }, { type: 'resume', at: 20 * 60_000, by: 'Anna' },
    { type: 'pause', at: 30 * 60_000, by: 'post:5' }, { type: 'stop', at: 33 * 60_000 + 40_000, by: 'auto' }];
  assert.equal(pauzeBijPostenMs(ev, 99 * 60_000), 10 * 60_000 + 40_000);
  assert.equal(pauzeBijPostenMs([{ type: 'pause', at: 0, by: 'post:1' }], 90_000), 90_000); // loopt nog
  const t = { name: 'A', color: 'rood', rank: 1, clock: { elapsedMs: 0 }, corrections: [], totalMs: 0,
    counts: { hit: 0, skipped_approved: 0, skipped_open: 0, rejected: 0, pending: 0 }, distanceM: 0, postPauzeMs: 10 * 60_000 + 40_000 };
  const regels = buildCsv([t]).slice(1).split('\r\n');
  assert.equal(regels[0].split(';').at(-1), 'Pauze bij posten');
  assert.equal(regels[1].split(';').at(-1), '11');
});
