import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zelfdeGang, hoekVerschil, maakCheck, magVerruimen } from '../scripts/onderzoek/parallelCheck.js';

const s = (x1, y1, x2, y2) => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
const route = s(0, 0, 200, 0);

test('gang-regel: stoep + rijbaan (6 m ernaast, evenwijdig) → dezelfde gang', () => {
  assert.equal(zelfdeGang(s(10, 6, 190, 6), route), true);
  assert.equal(zelfdeGang(s(10, -11, 190, -10), route), true); // fietspad aan de andere kant, licht schuin
});
test('gang-regel: weg op 30 m → andere weg', () => {
  assert.equal(zelfdeGang(s(10, 30, 190, 30), route), false);
});
test('gang-regel: kruisende weg → geen gang', () => {
  assert.equal(zelfdeGang(s(100, -50, 100, 50), route), false);
  assert.equal(zelfdeGang(s(100, 0, 110, 8), route), false); // aftakking onder ± 39°
});
test('gang-regel: grenzen 12 m en 20°', () => {
  assert.equal(zelfdeGang(s(10, 11.9, 190, 11.9), route), true);
  assert.equal(zelfdeGang(s(10, 12.5, 190, 12.5), route), false);
  assert.ok(Math.abs(hoekVerschil(s(0, 0, 10, 10), route) - 45) < 1e-9);
  assert.ok(Math.abs(hoekVerschil(s(10, 0, 0, 0), route)) < 1e-9); // richting telt niet
});
test('gang-regel: evenwijdig maar ervóór of erachter (niet naast) → geen gang', () => {
  assert.equal(zelfdeGang(s(250, 5, 400, 5), route), false);
});

// Klein wegennet in Overpass-vorm rond (52, 5): route oost–west, stoep op 6 m noord, parallelle weg op 30 m noord, zijweg noord–zuid.
const O = { lat: 52, lon: 5 };
const ll = (x, y) => ({ lat: O.lat + y / 110574, lon: O.lon + x / (111320 * Math.cos((O.lat * Math.PI) / 180)) });
let id = 1;
const way = (pts, tags) => ({ type: 'way', id: id++, nodes: pts.map(() => id++), geometry: pts.map(([x, y]) => ll(x, y)), tags });
const wegen = { elements: [
  way([[0, 0], [100, 0], [200, 0]], { highway: 'residential' }),
  way([[0, 6], [200, 6]], { highway: 'footway', footway: 'sidewalk' }),
  way([[0, 30], [200, 30]], { highway: 'residential' }),
  way([[100, -100], [100, 0]], { highway: 'residential' }),
  way([[0, 60], [200, 60]], { highway: 'motorway' }), // niet loopbaar
] };
const routeLL = [ll(0, 0), ll(100, 0), ll(200, 0)];

test('check: fix dichter bij een parallelle weg op 30 m dan bij de route → andere weg (met en zonder gang)', () => {
  const c = maakCheck(wegen, routeLL);
  assert.equal(c.andereWegDichter(ll(50, 20)), true);
  assert.equal(c.andereWegDichter(ll(50, 20), { gang: true }), true);
  assert.equal(magVerruimen(c, ll(50, 20), { gang: true }), false);
});
test('check: fix op de stoep telt zonder gang als andere weg, met gang niet', () => {
  const c = maakCheck(wegen, routeLL);
  assert.equal(c.andereWegDichter(ll(50, 5)), true);
  assert.equal(c.andereWegDichter(ll(50, 5), { gang: true }), false);
  assert.equal(magVerruimen(c, ll(50, 5), { gang: true }), true);
});
test('check: fix vlak bij de route → geen andere weg; route zelf en snelweg tellen niet', () => {
  const c = maakCheck(wegen, routeLL);
  assert.equal(c.andereWegDichter(ll(50, 2)), false);
  assert.equal(c.andereWegDichter(ll(50, 55)), true); // dichter bij de weg op 30 m dan bij de route, de snelweg telt niet
  assert.equal(c.andereWegDichter(ll(50, 70), { gang: true }), true);
  assert.equal(c.stats.gangStukken, 1);
});
test('check: zijweg (kruisend) bij het kruispunt telt als andere weg als de fix er dichter bij ligt', () => {
  const c = maakCheck(wegen, routeLL);
  assert.equal(c.andereWegDichter(ll(102, -20), { gang: true }), true);
});
test('zonder wegennet: terugval op het huidige gedrag (verruimen mag)', () => {
  assert.equal(magVerruimen(null, ll(50, 20)), true);
  const leeg = maakCheck({ elements: [] }, routeLL);
  assert.equal(magVerruimen(leeg, ll(50, 20)), true);
});

test('variant parallelCheck: niet-opsombaar, patch past; naast een kruispunt met een zijweg dichterbij geen verruiming (aan wel)', async () => {
  const { VARIANTEN, laadVariant } = await import('../scripts/simulatie/varianten.js');
  const { gebiedD, T0 } = await import('../scripts/simulatie/run.js');
  const { draaiHike } = await import('../scripts/vergelijk-adaptief.js');
  const { readFileSync } = await import('node:fs');
  assert.deepEqual(Object.keys(VARIANTEN), ['uit', 'aan']);
  const D = gebiedD('veluwe');
  const fx = JSON.parse(readFileSync(new URL('./fixtures/omgevingen/veluwe.json', import.meta.url), 'utf8'));
  const check = maakCheck(fx.wegen, D.o.route);
  const M = { aan: await laadVariant(VARIANTEN.aan), pc: await laadVariant(VARIANTEN.parallelCheck) };
  // fixes langs de route (25 m nauwkeurig), bij één checkpoint 22 m dwars op de route aan de kant van de zijweg
  const spoor = (cp, kant) => {
    const fixes = []; let dwars = 0, metAndere = 0;
    for (let s = 0; s <= D.R.length; s += 4) {
      let q = D.R.at(s);
      if (Math.abs(s - cp.routeDistanceM) <= 30) {
        const ll = D.P.ll(q); const th = D.straatRichting(ll.lat, ll.lon) + kant * Math.PI / 2;
        q = { x: q.x + 22 * Math.cos(th), y: q.y + 22 * Math.sin(th) }; dwars++;
        if (check.andereWegDichter(D.P.ll(q))) metAndere++;
      }
      const ll = D.P.ll(q); const ts = T0 + Math.round((s / 1.4) * 1000);
      fixes.push({ lat: ll.lat, lon: ll.lon, accuracy: Math.abs(s - cp.routeDistanceM) <= 30 ? 25 : 5, ts, rcv: ts + 1000 });
    }
    return { fixes, alleAnder: dwars > 0 && metAndere === dwars };
  };
  let getoetst = 0;
  for (const cp of D.cpsXY.filter((c) => c.seq > 1)) for (const kant of [1, -1]) {
    const { fixes, alleAnder } = spoor(cp, kant);
    if (!alleAnder) continue;
    const opts = { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { gpsAdaptief: true }, teams: [{ fixes }] };
    const hit = (m) => draaiHike(m, opts)[0].hits.some((h) => h.seq === cp.seq);
    if (!hit(M.aan)) continue;
    assert.equal(hit(M.pc), false, `parallelCheck cp ${cp.seq}`);
    getoetst++;
  }
  assert.ok(getoetst > 0, 'minstens één checkpoint getoetst');
});
