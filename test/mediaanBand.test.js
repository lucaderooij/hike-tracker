// Ronde 4 Taak 5: mediaanband en "± X m" voor de nauwkeurigheidskaart (puur, zonder DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANDEN } from '../server/logic/nauwkeurigheidKaart.js';
import { BANDEN as BANDEN_UI, mediaanBand, mediaanMeters, mediaanTekst, vakTekst } from '../public/js/shared/mediaanBand.js';

test('banden van de pagina gelijk aan die van de server', () => {
  assert.deepEqual(BANDEN_UI, BANDEN);
});

test('mediaanband: de band waarin 50 % valt', () => {
  assert.equal(mediaanBand([100, 0, 0, 0, 0]), 0);
  assert.equal(mediaanBand([50, 50, 0, 0, 0]), 0, 'precies 50 % in de eerste band → eerste band');
  assert.equal(mediaanBand([49, 51, 0, 0, 0]), 1);
  assert.equal(mediaanBand([10, 20, 30, 20, 20]), 2);
  assert.equal(mediaanBand([0, 0, 0, 0, 100]), 4);
  assert.equal(mediaanBand([33, 33, 33, 0, 0]), 1, 'afronding: som 99');
  assert.equal(mediaanBand(null), null);
  assert.equal(mediaanBand([0, 0, 0, 0, 0]), null);
});

test('mediaan in meters: lineair binnen de band, > 50 m → null', () => {
  assert.equal(mediaanMeters([100, 0, 0, 0, 0]), 3, '0–5 m, helft → 2,5 → 3');
  assert.equal(mediaanMeters([20, 50, 30, 0, 0]), 8, '5 + 5 × 30/50 = 8');
  assert.equal(mediaanMeters([0, 0, 100, 0, 0]), 15);
  assert.equal(mediaanMeters([0, 0, 0, 0, 100]), null);
  assert.equal(mediaanMeters(null), null);
});

test('teksten', () => {
  assert.equal(mediaanTekst([20, 50, 30, 0, 0]), '± 8 m');
  assert.equal(mediaanTekst([0, 0, 0, 0, 100]), 'meer dan 50 m');
  assert.equal(vakTekst({ n: 240, p: 5, gemeld: [20, 50, 30, 0, 0] }, 'gemeld'),
    '± 8 m nauwkeurig (mediaan), 240 metingen van 5 patrouilles');
  assert.equal(vakTekst({ n: 1240, p: 3, gemeld: [0, 0, 0, 0, 100] }, 'gemeld'),
    'Minder nauwkeurig dan 50 m (mediaan), 1.240 metingen van 3 patrouilles');
  assert.equal(vakTekst({ n: 40, p: 3, gemeld: [100, 0, 0, 0, 0], gemeten: null }, 'gemeten'),
    'Nog niet gemeten langs de weg, 40 metingen van 3 patrouilles');
});

test('band 0 geeft geen schijnprecisie: "5 m of beter"', () => {
  assert.equal(mediaanTekst([100, 0, 0, 0, 0]), '5 m of beter');
  assert.equal(vakTekst({ n: 40, p: 3, gemeld: [80, 20, 0, 0, 0] }, 'gemeld'),
    '5 m of beter nauwkeurig (mediaan), 40 metingen van 3 patrouilles');
});
