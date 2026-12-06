// Na ronde 3 (opdracht D): gpsAdaptief in de echte tracking (ingest) en de melding "van de route".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';
import { createTracking } from '../server/services/tracking.js';
import { parseGpx } from '../server/geo/gpx.js';
import { findJunctions } from '../server/geo/junctions.js';
import { routeIndex } from '../server/geo/route.js';

// Ronde 4 Taak 12: adaptief afstrepen werkt alleen met HT_GPS_ADAPTIEF=1; dit bestand test de functie zelf, dus de vlag staat aan.
process.env.HT_GPS_ADAPTIEF = '1';

const T0 = 1e12 - 4e7;
const offM = (p, n, e) => ({ lat: p.lat + n / 111195, lon: p.lon + e / (111195 * Math.cos(p.lat * Math.PI / 180)) });

function setup(route, cps, settings) {
  const repo = createRepo(openDb(':memory:'));
  const hikeId = repo.createHike({ name: 'Test' });
  const { cum } = routeIndex(route);
  repo.setRoute(hikeId, route.map((p) => [p.lat, p.lon]), cum.at(-1));
  repo.replaceCheckpoints(hikeId, cps);
  repo.setHikeStatus(hikeId, 'active');
  if (settings) repo.updateHike(hikeId, { settings });
  const teamId = repo.createTeam({ hikeId, name: 'Rood', color: 'rood', code: 'AAAAAA' });
  const tracking = createTracking({ repo, realtime: null, now: () => 1e12 });
  return { repo, teamId, tracking, team: { role: 'team', teamId, hikeId } };
}

// Demo-route Abcoude met ruis én wisselende nauwkeurigheid (4–40 m, af en toe 60 m), zodat alle paden geraakt worden.
const g = parseGpx(readFileSync(new URL('./fixtures/demo-route.gpx', import.meta.url), 'utf8'));
const cps = findJunctions(g.points, JSON.parse(readFileSync(new URL('./fixtures/demo-overpass.json', import.meta.url), 'utf8')),
  { matchToleranceM: 12, mergeM: 5 });
const idx = routeIndex(g.points);
const posAt = (d) => { const { pts, cum } = idx; const i = cum.findIndex((c) => c >= d);
  if (i < 0) return pts.at(-1); if (i === 0) return pts[0];
  const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return { lat: pts[i - 1].lat + f * (pts[i].lat - pts[i - 1].lat), lon: pts[i - 1].lon + f * (pts[i].lon - pts[i - 1].lon) }; };
function plan(seed) {
  let x = seed; const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  const out = []; let t = T0;
  for (let d = 0; d <= idx.cum.at(-1); d += 5, t += 4000) {
    const acc = r() < 0.05 ? 60 : Math.round(4 + 36 * r() ** 3);
    const sd = acc / 1.5;
    out.push({ ...offM(posAt(d), sd * gauss(), sd * gauss()), accuracy: acc, ts: t, trueD: d });
  }
  return out;
}
function run(settings, seed) {
  const s = setup(g.points, cps, settings);
  const fixes = plan(seed);
  for (let i = 0; i < fixes.length; i += 400) s.tracking.ingest(s.team, fixes.slice(i, i + 400));
  return { hits: s.repo.listHits(s.teamId).map((h) => [h.checkpointSeq, h.at]),
    clock: s.repo.listClockEvents(s.teamId).map((e) => [e.type, e.at]) };
}
const vingerafdruk = (r) => createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0, 16);

test('gpsAdaptief uit = exact het gedrag van vóór de wijziging (zelfde hits en kloktijden, 3 ruisige runs)', () => {
  // Hits: vingerafdrukken van de code van vóór opdracht D (main a7e1706), ongewijzigd ook na ronde 4 Taak 1 (nagerekend
  // met 3dd8e63). Klok (start/finish): eigen vingerafdruk ná de klokstart-fix van ronde 4 Taak 1 (M1), die alleen de
  // starttijd verschuift (seed 1 +10,7 s, seed 2 +0,5 s). Splitsing = keuze B van de gebruiker, 2026-12-06.
  const GOUD_HITS = { 1: '18bacdc36a4e48cf', 2: 'ec836e44db396a54', 3: '36fb3703f6392ca8' };
  const GOUD_KLOK = { 1: 'd951436d9b7bdfaa', 2: '2e33d29cf9cb0dcf', 3: 'ba16ee4aa1e3aad3' };
  for (const seed of [1, 2, 3]) {
    const oud = run(null, seed);
    assert.equal(vingerafdruk(oud.hits), GOUD_HITS[seed], `hits seed ${seed}`);
    assert.equal(vingerafdruk(oud.clock), GOUD_KLOK[seed], `klok seed ${seed}`);
    assert.deepEqual(run({ gpsAdaptief: false }, seed), oud);
  }
});

// Telling per run: goed = hit binnen 45 m routeafstand van het checkpoint; te vroeg = > 45 m vóór aankomst; te laat = > 45 m erna.
function telling(seed, settings) {
  const trueAt = new Map(plan(seed).map((f) => [f.ts, f.trueD]));
  const t = { goed: 0, vroeg: 0, laat: 0 };
  for (const [seq, at] of run(settings, seed).hits) {
    const dd = trueAt.get(at) - cps[seq].routeDistanceM;
    if (dd < -45) t.vroeg++; else if (dd > 45) t.laat++; else t.goed++;
  }
  return t;
}
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

test('gpsAdaptief aan, 20 ruisige runs samen: minstens zo veel goede hits en niet meer te vroege of te late hits dan uit', () => {
  // Adaptief is géén "nooit minder hits" per run: de ruimere routematch en een eerdere hit verschuiven het anker, waardoor
  // een checkpoint vlak vóór een ander soms overgeslagen wordt. Daarom een statistische eis over vaste seeds (VALIDATION).
  const som = (st) => SEEDS.map((sd) => telling(sd, st)).reduce((a, b) => ({ goed: a.goed + b.goed, vroeg: a.vroeg + b.vroeg, laat: a.laat + b.laat }));
  const uit = som(null), aan = som({ gpsAdaptief: true });
  if (process.env.DIAG) console.log('TELLING', JSON.stringify({ uit, aan }));
  assert.ok(aan.goed >= uit.goed, JSON.stringify({ uit, aan }));
  assert.ok(aan.vroeg <= uit.vroeg, JSON.stringify({ uit, aan }));
  assert.ok(aan.laat <= uit.laat, JSON.stringify({ uit, aan }));
});

// Rechte route noord, checkpoint op 222 m; fixes elke 60 s, de laatste 20 m oost van het checkpoint.
const LON = 4.95;
const at = (i) => ({ lat: 52.3 + i * 0.001, lon: LON });
const rechte = (settings) => setup([at(0), at(10)], [{ seq: 0, ...at(2), routeDistanceM: 222.4 }], settings);
const naderen = (acc) => [{ ...at(0), accuracy: 5, ts: T0 }, { ...at(1), accuracy: 5, ts: T0 + 60_000 },
  { ...offM(at(2), 0, 20), accuracy: acc, ts: T0 + 120_000 }];

test('ingest gpsAdaptief: a = 25 op 20 m van het checkpoint streept af (uit: niet); a = 5 niet', () => {
  const aan = rechte({ gpsAdaptief: true }); aan.tracking.ingest(aan.team, naderen(25));
  assert.deepEqual(aan.repo.listHits(aan.teamId).map((h) => h.checkpointSeq), [0]);
  const uit = rechte(); uit.tracking.ingest(uit.team, naderen(25));
  assert.equal(uit.repo.listHits(uit.teamId).length, 0);
  const goed = rechte({ gpsAdaptief: true }); goed.tracking.ingest(goed.team, naderen(5));
  assert.equal(goed.repo.listHits(goed.teamId).length, 0);
});

test('ingest gpsAdaptief: nooit verder dan rMax (25 m), ook met a = 45', () => {
  const s = rechte({ gpsAdaptief: true });
  s.tracking.ingest(s.team, [{ ...at(0), accuracy: 5, ts: T0 }, { ...at(1), accuracy: 5, ts: T0 + 60_000 },
    { ...offM(at(2), 0, 33), accuracy: 45, ts: T0 + 120_000 }]);
  assert.equal(s.repo.listHits(s.teamId).length, 0);
});

test('ingest gpsAdaptief: niet gematchte fix (a = 37, 110 m vóór het checkpoint, binnen de tijdpoort) streept niet af', () => {
  // Scenario uit de review (demoroute seed 40, cp 26): a = 37 > 3 × matchToleranceM, dus geen routematch → tijdpoort-terugval,
  // die met de vaste straal moet werken. Patrouille werkelijk op 111 m, de fix ligt door ruis op 21,5 m van het checkpoint (222 m).
  for (const st of [null, { gpsAdaptief: true }]) {
    const s = rechte(st);
    s.tracking.ingest(s.team, [{ ...at(0), accuracy: 5, ts: T0 }, { ...at(1), accuracy: 5, ts: T0 + 60_000 },
      { ...offM(at(2), 0, 21.5), accuracy: 37, ts: T0 + 90_000 }]);
    assert.equal(s.repo.listHits(s.teamId).length, 0, JSON.stringify(st));
  }
});

test('ingest gpsAdaptief: checkpoint buiten het venster / ver vooruit wordt ook met a = 30 niet afgestreept', () => {
  // Checkpoint ver vooruit (667 m), fix met a = 30 op 10 m ervan, 60 s na een fix op 111 m: uit blokkeert de tijdpoort
  // (3 m/s × 60 s + 75), aan is de fix een uitschieter (sprong > 3 × 60 + 40 = 220 m). Beide: geen hit.
  const ver = (st) => setup([at(0), at(10)], [{ seq: 0, ...at(6), routeDistanceM: 667.2 }], st);
  for (const st of [null, { gpsAdaptief: true }]) {
    const s = ver(st);
    s.tracking.ingest(s.team, [{ ...at(0), accuracy: 5, ts: T0 }, { ...at(1), accuracy: 5, ts: T0 + 60_000 },
      { ...offM(at(6), 0, 10), accuracy: 30, ts: T0 + 120_000 }]);
    assert.equal(s.repo.listHits(s.teamId).length, 0);
  }
});

test('ingest gpsAdaptief: terugval-start (telefoon pas op 300 m aan) gebeurt altijd en is nooit later dan uit (20 runs)', () => {
  // Adaptief mag de terugval-start iets eerder laten vallen (het echte vertrek lag vóór de eerste hit); nooit later dan uit + 8 s.
  const verschil = [];
  for (const seed of SEEDS) {
    const fixes = plan(seed).filter((f) => f.trueD >= 300);
    const start = (st) => {
      const s = setup(g.points, cps, st);
      for (let i = 0; i < fixes.length; i += 400) s.tracking.ingest(s.team, fixes.slice(i, i + 400));
      return s.repo.listClockEvents(s.teamId).find((e) => e.type === 'start')?.at;
    };
    const uit = start(null), aan = start({ gpsAdaptief: true });
    assert.ok(uit != null && aan != null, `seed ${seed}: geen start`);
    assert.ok(aan <= uit + 8000, `seed ${seed}: aan ${(aan - uit) / 1000} s later`);
    verschil.push((aan - uit) / 1000);
  }
  if (process.env.DIAG) console.log('STARTVERSCHIL', JSON.stringify(verschil));
});
