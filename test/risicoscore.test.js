// Ronde 4 Taak 6: risicoscore per checkpoint (prototype in scripts/onderzoek).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kenmerken, score, afstandTotRing, DREMPELS } from '../scripts/onderzoek/risicoscore.js';

const C = { lat: 52.0, lon: 5.0 };
const kx = 111195 * Math.cos((52 * Math.PI) / 180);
/** Rechthoek in meters rond C: x0..x1 oost, y0..y1 noord → ring [[lat, lon]]. */
const vak = (x0, y0, x1, y1) => [[y0, x0], [y0, x1], [y1, x1], [y1, x0], [y0, x0]].map(([y, x]) => [C.lat + y / 111195, C.lon + x / kx]);

test('bos: checkpoint midden in het bos → hoog, onder bomen', () => {
  const k = kenmerken(C, [{ soort: 'weiland', ring: vak(-500, -500, 500, 500) }, { soort: 'bos', ring: vak(-200, -200, 200, 200) }]);
  assert.equal(k.bos25, 1);
  assert.deepEqual(score(k), { klasse: 'hoog', redenen: ['onder bomen'] });
});

test('bosrand: een derde bos binnen 25 m → midden; een open plek bovenop het bos telt niet als bos', () => {
  const rand = kenmerken(C, [{ soort: 'bos', ring: vak(10, -100, 200, 100) }]);
  assert.ok(rand.bos25 > DREMPELS.bosMidden && rand.bos25 < DREMPELS.bosHoog, `bos25 ${rand.bos25}`);
  assert.equal(score(rand).klasse, 'midden');
  const plek = kenmerken(C, [{ soort: 'bos', ring: vak(-200, -200, 200, 200) }, { soort: 'heide', ring: vak(-40, -40, 40, 40) }]);
  assert.equal(plek.bos25, 0);
  assert.equal(score(plek).klasse, 'laag');
});

test('open: heide en weiland → laag, zonder redenen', () => {
  const k = kenmerken(C, [{ soort: 'heide', ring: vak(-300, -300, 0, 300) }, { soort: 'weiland', ring: vak(0, -300, 300, 300) }]);
  assert.equal(k.bos25, 0); assert.equal(k.hoogbouwM, Infinity);
  assert.deepEqual(score(k), { klasse: 'laag', redenen: [] });
  assert.deepEqual(score(kenmerken(C, [])), { klasse: 'laag', redenen: [] });
});

test('hoogbouw: binnen 50 m → hoog; op 60 m niet; gewone bebouwing rondom → midden', () => {
  const dicht = kenmerken(C, [{ soort: 'hoogbouw', ring: vak(30, -20, 60, 20) }]);
  assert.ok(Math.abs(dicht.hoogbouwM - 30) < 0.5, `afstand ${dicht.hoogbouwM}`);
  assert.deepEqual(score(dicht), { klasse: 'hoog', redenen: ['hoogbouw'] });
  assert.equal(score(kenmerken(C, [{ soort: 'hoogbouw', ring: vak(60, -20, 90, 20) }])).klasse, 'laag');
  const wijk = kenmerken(C, [{ soort: 'bebouwing', ring: vak(-300, -300, 300, 300) }]);
  assert.equal(wijk.bebouwing50, 1);
  assert.deepEqual(score(wijk), { klasse: 'midden', redenen: ['bebouwing'] });
});

test('eigen nauwkeurigheidskaart: band 20–50 m → hoog, 10–20 m → midden, onbekend telt niet', () => {
  assert.equal(score({ gemetenBand: 3 }).klasse, 'hoog');
  assert.equal(score({ gemetenBand: 2 }).klasse, 'midden');
  assert.equal(score({ gemetenBand: null }).klasse, 'laag');
  assert.deepEqual(score({ bos25: 0.6, gemetenBand: 4 }).redenen, ['onder bomen', 'eigen kaart: slecht']);
});

test('afstandTotRing: 0 binnen, loodrecht naar de rand buiten', () => {
  const ring = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.equal(afstandTotRing({ x: 5, y: 5 }, ring), 0);
  assert.equal(afstandTotRing({ x: 13, y: 5 }, ring), 3);
});

test('variant risico: niet-opsombaar, patch past, en een hoog-risico-checkpoint telt op 20 m wél mee (uit: niet)', async () => {
  const { VARIANTEN, RISICO_EXTRA_M, laadVariant } = await import('../scripts/simulatie/varianten.js');
  const { hoogRisicoSleutels, scoreGebied, cpSleutel } = await import('../scripts/onderzoek/risicoscore.js');
  const { gebiedD, T0 } = await import('../scripts/simulatie/run.js');
  const { draaiHike } = await import('../scripts/vergelijk-adaptief.js');
  assert.deepEqual(Object.keys(VARIANTEN), ['uit', 'aan']);
  assert.equal(RISICO_EXTRA_M, 10);
  assert.ok(hoogRisicoSleutels().length > 0);
  const D = gebiedD('zuid-limburg');
  const doel = scoreGebied('zuid-limburg').find((c) => c.klasse === 'hoog' && c.seq > 2);
  assert.ok(hoogRisicoSleutels().includes(cpSleutel(doel)));
  const cp = D.cpsXY.find((c) => c.seq === doel.seq);
  const fixes = [];
  for (let s = 0; s <= D.R.length; s += 4) {
    let q = D.R.at(s);
    if (Math.abs(s - cp.routeDistanceM) <= 40) { // 20 m dwars op de route langs het checkpoint
      const ll = D.P.ll(q); const th = D.straatRichting(ll.lat, ll.lon) + Math.PI / 2;
      q = { x: q.x + 20 * Math.cos(th), y: q.y + 20 * Math.sin(th) };
    }
    const ll = D.P.ll(q); const ts = T0 + Math.round((s / 1.4) * 1000);
    fixes.push({ lat: ll.lat, lon: ll.lon, accuracy: 5, ts, rcv: ts + 1000 });
  }
  const opts = { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { gpsAdaptief: false }, teams: [{ fixes }] };
  const uit = draaiHike(await laadVariant(VARIANTEN.uit), opts)[0].hits.map((h) => h.seq);
  const risico = draaiHike(await laadVariant(VARIANTEN.risico), opts)[0].hits.map((h) => h.seq);
  assert.ok(!uit.includes(doel.seq), 'uit: 20 m naast het checkpoint telt niet');
  assert.ok(risico.includes(doel.seq), 'risico: 20 m naast een hoog-risico-checkpoint telt wel');
});
