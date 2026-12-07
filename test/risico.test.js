// Ronde 5 Taak 5 (I6, P8): risicoklasse in de app gelijk aan het prototype van ronde 4 (scripts/onderzoek/risicoscore.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OMGEVINGEN, laadOmgeving } from '../scripts/simulatie/omgevingen.js';
import * as proto from '../scripts/onderzoek/risicoscore.js';
import { DREMPELS, STAP_M, kenmerken, score, redenTekst, risicoVan, RISICO_EXTRA_M, mediaanBandVan } from '../server/logic/risico.js';
import { bepaalRisico } from '../server/services/risico.js';
import { celVan } from '../server/logic/nauwkeurigheidKaart.js';

test('zelfde drempels en rasterstap als het prototype', () => {
  assert.deepEqual(DREMPELS, proto.DREMPELS);
  assert.equal(STAP_M, proto.STAP_M);
  assert.equal(RISICO_EXTRA_M, 10);
});

test('gelijkheid: alle checkpoints van de 7 bankgebieden krijgen dezelfde klasse, redenen en kenmerken', () => {
  let n = 0; const tel = { laag: 0, midden: 0, hoog: 0 };
  for (const o of OMGEVINGEN) {
    const p = proto.scoreGebied(o.naam);
    const om = laadOmgeving(o.naam);
    assert.equal(p.length, om.checkpoints.length);
    om.checkpoints.forEach((c, i) => {
      const k = kenmerken(c, om.vlakken);
      const s = score(k);
      assert.deepEqual({ ...k, ...s }, { bos25: p[i].bos25, bebouwing50: p[i].bebouwing50, hoogbouwM: p[i].hoogbouwM, klasse: p[i].klasse, redenen: p[i].redenen },
        `${o.naam} cp ${c.seq}`);
      assert.deepEqual(risicoVan(c, om.vlakken), s);
      tel[s.klasse]++; n++;
    });
  }
  assert.ok(n > 50, `${n} checkpoints`);
  assert.ok(tel.hoog > 0 && tel.laag > 0, JSON.stringify(tel));
});

test('redenTekst: gewone taal', () => {
  assert.equal(redenTekst('onder bomen'), 'onder bomen');
  assert.equal(redenTekst('bosrand'), 'aan de bosrand');
  assert.equal(redenTekst('hoogbouw'), 'tussen hoge gebouwen');
  assert.equal(redenTekst('bebouwing'), 'tussen gebouwen');
  assert.equal(redenTekst('eigen kaart: slecht'), 'eigen metingen: slecht');
});

const C = { lat: 52.0, lon: 5.0 };
const kx = 111195 * Math.cos((52 * Math.PI) / 180);
const vak = (x0, y0, x1, y1) => [[y0, x0], [y0, x1], [y1, x1], [y1, x0], [y0, x0]].map(([y, x]) => [C.lat + y / 111195, C.lon + x / kx]);
const osmMet = (vlakken) => ({ vlakken: true, vlakkenRond: () => vlakken });
const cel = (gemeten) => ({ n: 100, bijdragen: 5, gemeld: [100, 0, 0, 0, 0], gemeten });

test('gemeten band 3 maakt van "laag" geen "hoog", maar voegt wel de reden toe', () => {
  const open = [{ soort: 'weiland', ring: vak(-300, -300, 300, 300) }];
  const sleutel = celVan(C.lat, C.lon).sleutel;
  const nkCel = (s) => (s === sleutel ? cel([0, 0, 10, 80, 10]) : null);
  assert.equal(mediaanBandVan([0, 0, 10, 80, 10]), 3);
  assert.deepEqual(bepaalRisico({ osmDb: osmMet(open), nkCel }, C), { klasse: 'laag', redenen: ['eigen kaart: slecht'] });
  // band 2 voegt niets toe; te weinig bijdragen telt niet mee
  assert.deepEqual(bepaalRisico({ osmDb: osmMet(open), nkCel: () => cel([0, 10, 80, 10, 0]) }, C), { klasse: 'laag', redenen: [] });
  assert.deepEqual(bepaalRisico({ osmDb: osmMet(open), nkCel: () => ({ ...cel([0, 0, 0, 100, 0]), bijdragen: 1 }) }, C), { klasse: 'laag', redenen: [] });
  // bos blijft hoog, met beide redenen
  const bos = [{ soort: 'bos', ring: vak(-200, -200, 200, 200) }];
  assert.deepEqual(bepaalRisico({ osmDb: osmMet(bos), nkCel }, C), { klasse: 'hoog', redenen: ['onder bomen', 'eigen kaart: slecht'] });
});

test('zonder vlak of osm.db: klasse null, geen fout', () => {
  assert.deepEqual(bepaalRisico({ osmDb: null, nkCel: () => null }, C), { klasse: null, redenen: [] });
  assert.deepEqual(bepaalRisico({ osmDb: { vlakken: false, vlakkenRond: () => [] } }, C), { klasse: null, redenen: [] });
});
