// Ronde 4 Taak 9: prototype achteraf corrigeren (scripts/onderzoek/achteraf.js, achteraf-bank.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { achteraf, achterafUitDb, kansM3, smooth, uitlegTekst, ACHTERAF } from '../scripts/onderzoek/achteraf.js';
import { voorstellen, combineer } from '../scripts/onderzoek/achteraf-bank.js';

const LAT0 = 52.25, LON0 = 4.9, M = 111_195, K = Math.cos((LAT0 * Math.PI) / 180);
const ll = (x, y) => ({ lat: LAT0 + y / M, lon: LON0 + x / (M * K) });
const T = Date.UTC(2026, 5, 6, 8);
/** Rechte weg langs y=0, 1,3 m/s, fix elke 5 s; ruis(i) → [dx, dy]. */
function spoor({ tot = 600, ruis = () => [0, 0], acc = 5 } = {}) {
  const f = [];
  for (let i = 0, x = 0; x <= tot; i++, x += 6.5) { const [dx, dy] = ruis(i); f.push({ ...ll(x + dx, dy), ts: T + i * 5000, accuracy: acc }); }
  return f;
}
const cpsOp = (xs, y = 0) => xs.map((x, i) => ({ seq: i, ...ll(x, y) }));
const zonderMs = (r) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'ms' ? undefined : v)));

test('deterministisch: dezelfde invoer geeft exact hetzelfde oordeel, ook met ruis en op de bank', async () => {
  let s = 7; const u = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const fixes = spoor({ ruis: () => [u() * 30, u() * 30], acc: 15 });
  const cps = cpsOp([100, 250, 400], 0).concat([{ seq: 3, ...ll(300, 40) }]);
  const a = achteraf({ cps, fixes, alleOordelen: true }), b = achteraf({ cps, fixes: [...fixes].reverse(), alleOordelen: true });
  assert.deepEqual(zonderMs(a), zonderMs(b));
  const { achterafJob } = await import('../scripts/onderzoek/achteraf-bank.js');
  const { ruimVariantenOp } = await import('../scripts/simulatie/varianten.js');
  try {
    const job = { gebied: 'veluwe', padNr: 4, seed: 2, klassen: ['T4'] };
    const [x] = await achterafJob(job), [y] = await achterafJob(job);
    for (const n of Object.keys(x.v)) assert.deepEqual(x.v[n].hits, y.v[n].hits, n);
  } finally { ruimVariantenOp(); }
});

test('handmatige keuzes van leiding (tabel overrides) blijven altijd staan', () => {
  // database zoals in productie: hits en overrides per team; status 'hit' = handmatig gehaald, andere status = handmatig niet
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'test' });
  const route = [ll(0, 0), ll(600, 0)];
  repo.setRoute(hikeId, route, 600);
  // cp 0 en 1 op de weg (gehaald), cp 2 100 m van de weg (niet gehaald)
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...ll(150, 0), routeDistanceM: 150 }, { seq: 1, ...ll(300, 0), routeDistanceM: 300 }, { seq: 2, ...ll(450, 100), routeDistanceM: 450 }]);
  const teamId = repo.createTeam({ hikeId, name: 'A', color: 'rood', code: 'A00001' });
  repo.insertFixes(spoor().map((f) => ({ ...f, hikeId, teamId, receivedAt: f.ts })));
  const cps = repo.listCheckpoints(hikeId), fixes = repo.listFixes({ hikeId, teamId });
  const auto = achteraf({ cps, fixes, overrides: repo.listOverrides(teamId) });
  assert.deepEqual(auto.oordeel.map((o) => o.status), ['gehaald', 'gehaald', 'niet']);
  assert.ok(auto.oordeel.every((o) => !o.handmatig));
  repo.setOverride({ teamId, checkpointSeq: 1, status: 'rejected', by: 'leiding', at: T });
  repo.setOverride({ teamId, checkpointSeq: 2, status: 'hit', by: 'leiding', at: T });
  for (const methode of ['m1', 'm3', 'm4']) {
    const r = achteraf({ cps, fixes, overrides: repo.listOverrides(teamId), methode });
    assert.deepEqual(r.oordeel.map((o) => o.status), ['gehaald', 'niet', 'gehaald'], methode);
    assert.deepEqual(r.oordeel.map((o) => o.handmatig), [false, true, true]);
    assert.equal(r.oordeel[1].uitleg.script, 'gehaald', 'het script had cp 1 gehaald, leiding wint');
    assert.equal(r.oordeel[2].uitleg.script, 'niet');
    assert.match(uitlegTekst(r.oordeel[2]), /handmatig door leiding/);
  }
});

test('achterafUitDb leest checkpoints, fixes en overrides uit een database (kopie)', async () => {
  const db = openDb(':memory:'); const repo = createRepo(db);
  const hikeId = repo.createHike({ name: 'test' });
  repo.setRoute(hikeId, [ll(0, 0), ll(600, 0)], 600);
  repo.replaceCheckpoints(hikeId, [{ seq: 0, ...ll(150, 0), routeDistanceM: 150 }, { seq: 1, ...ll(450, 100), routeDistanceM: 450 }]);
  const teamId = repo.createTeam({ hikeId, name: 'A', color: 'rood', code: 'A00001' });
  repo.insertFixes(spoor().map((f) => ({ ...f, hikeId, teamId, receivedAt: f.ts })));
  repo.setOverride({ teamId, checkpointSeq: 1, status: 'hit', by: 'leiding', at: T });
  const [t] = await achterafUitDb({ db, hikeId });
  assert.equal(t.teamId, teamId);
  assert.deepEqual(t.oordeel.map((o) => [o.status, o.handmatig]), [['gehaald', false], ['gehaald', true]]);
  assert.equal(t.methodes.m2, null, 'zonder wegennet geen m2; m4 = m1 én m3');
});

test('een goed spoor geeft dezelfde hits als live (synthetisch en op de bank)', async () => {
  const fixes = spoor({ ruis: (i) => [0, (i % 3) - 1], acc: 5 });
  const cps = cpsOp([50, 200, 350, 500]).concat([{ seq: 4, ...ll(300, 80) }]);
  const r = achteraf({ cps, fixes });
  for (const m of ['m1', 'm3', 'm4']) assert.deepEqual(r.methodes[m].hits.map((h) => h.seq), [0, 1, 2, 3], m);
  assert.ok(r.oordeel.slice(0, 4).every((o) => o.kans > 0.95) && r.oordeel[4].kans < 0.01);
  // bank: T1 (goede telefoon) op paden waar live alles goed heeft → achteraf (m1, m2, m3, m4) dezelfde hits
  const { achterafJob } = await import('../scripts/onderzoek/achteraf-bank.js');
  const { ruimVariantenOp } = await import('../scripts/simulatie/varianten.js');
  try {
    let n = 0;
    for (const [gebied, padNr, seed] of [['abcoude', 1, 1], ['veluwe', 1, 1], ['ginkel', 1, 2], ['krimpenerwaard', 1, 1]]) {
      const [x] = await achterafJob({ gebied, padNr, seed, klassen: ['T1'] });
      if (x.v.uit.FN || x.v.uit.FP) continue;
      n++;
      for (const m of ['m1', 'm2', 'm3', 'm4']) assert.deepEqual([...x.v[`${m} achteraf`].hits].sort((a, b) => a - b), [...x.v.uit.hits].sort((a, b) => a - b), `${gebied} ${m}`);
    }
    assert.ok(n >= 2, 'minstens twee foutloze live-runs vergeleken');
  } finally { ruimVariantenOp(); }
});

test('Kalman-smoother: vloeiend spoor ligt dichter bij de ware weg dan de ruwe fixes; gat > 120 s breekt het spoor', () => {
  let s = 3; const u = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const fixes = spoor({ ruis: () => [u() * 20, u() * 20], acc: 10 });
  const pts = fixes.map((f) => ({ x: (f.lon - LON0) * M * K, y: (f.lat - LAT0) * M, ts: f.ts, acc: f.accuracy }));
  const [st] = smooth(pts);
  const rms = (a) => Math.sqrt(a.reduce((x, p) => x + p.y * p.y, 0) / a.length);
  assert.ok(rms(st) < rms(pts) / 2, `rms ${rms(st).toFixed(1)} vs ${rms(pts).toFixed(1)}`);
  const gat = pts.map((p, i) => (i >= 40 ? { ...p, ts: p.ts + 200_000 } : p));
  assert.equal(smooth(gat).length, 2);
});

test('kans m3: dichtbij hoog, ver laag, 17,5 m = ½; meer onzekerheid (risico) maakt de kans minder uitgesproken', () => {
  assert.ok(kansM3(2, 5) > 0.99);
  assert.ok(kansM3(33, 5) < 0.01);
  assert.ok(Math.abs(kansM3(ACHTERAF.ALT_M / 2, 9) - 0.5) < 1e-9);
  assert.ok(kansM3(8, 5 * 1.5) < kansM3(8, 5));
});

test('variant c: voorstellen en combineren (alles, ook schrappen, alleen zeker)', () => {
  const live = [{ seq: 1, at: 1 }, { seq: 2, at: 2 }], ach = [{ seq: 1, at: 1 }, { seq: 3, at: 3 }, { seq: 4, at: 4 }];
  const oordeel = [{ seq: 1, kans: 0.99 }, { seq: 2, kans: 0.05 }, { seq: 3, kans: 0.95 }, { seq: 4, kans: 0.7 }];
  const vs = voorstellen(live, ach, oordeel);
  assert.deepEqual(vs.plus.map((x) => x.seq), [3, 4]); assert.deepEqual(vs.min.map((x) => x.seq), [2]);
  const seqs = (soort) => combineer(live, ach, vs, soort).hits.map((h) => h.seq);
  assert.deepEqual(seqs('c+'), [1, 2, 3, 4]);
  assert.deepEqual(seqs('c±'), [1, 3, 4]);
  assert.deepEqual(seqs('cK+'), [1, 2, 3], 'alleen toevoegen, kans ≥ 0,9');
  assert.deepEqual(seqs('cK−'), [1, 3], 'ook schrappen bij kans ≤ 0,1');
  assert.deepEqual(combineer(live, ach, vs, 'cK−').min.map((x) => x.seq), [2]);
});
