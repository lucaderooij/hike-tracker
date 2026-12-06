// Ronde 4 Taak 4: pure functies van de nauwkeurigheidskaart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CEL_M, MIN_BIJDRAGEN, MIN_METINGEN, BANDEN, celVan, bijdragenVanTeam, voegSamen, zichtbaar, celVoorApi, bandVan }
  from '../server/logic/nauwkeurigheidKaart.js';
import { ACC_BANDEN } from '../server/routes/hikes.js';
import { haversineM } from '../server/geo/geo.js';

const DLAT = 1 / 111_320; // graden per meter noord

test('constanten; BANDEN is ACC_BANDEN (geen duplicaat)', () => {
  assert.equal(CEL_M, 50); assert.equal(MIN_BIJDRAGEN, 3); assert.equal(MIN_METINGEN, 30);
  assert.deepEqual(BANDEN, [5, 10, 20, 50, null]);
  assert.equal(ACC_BANDEN, BANDEN);
  assert.deepEqual([3, 5, 6, 10, 20, 49, 50, 51, Infinity].map(bandVan), [0, 0, 1, 1, 2, 3, 3, 4, 4]);
});

test('raster: vakken ± 50 m, midden in het vak, twee punten 30 m uit elkaar in hetzelfde of een buurvak', () => {
  for (let i = 0; i < 200; i++) {
    const lat = 52.2 + i * 0.000137, lon = 4.9 + i * 0.000291;
    const a = celVan(lat, lon), b = celVan(lat + 30 * DLAT, lon);
    assert.deepEqual(celVan(lat, lon), a, 'consistent');
    const [ra, ca] = a.sleutel.split(':').map(Number), [rb, cb] = b.sleutel.split(':').map(Number);
    assert.ok(rb - ra >= 0 && rb - ra <= 1 && cb === ca);
    assert.ok(haversineM(a, { lat, lon }) <= 36, 'midden ligt binnen het vak');
    assert.deepEqual(celVan(a.lat, a.lon).sleutel, a.sleutel, 'midden ligt in eigen vak');
  }
  const a = celVan(52.2, 4.9), n = celVan(52.2 + 50 * DLAT + 1e-9, 4.9);
  assert.ok(Math.abs(haversineM(a, n) - 50) < 1, 'buurvak 50 m verder');
});

test('uitdunnen: 1 uur stilstaan in één vak met fixes elke 3 s geeft ≤ 360 metingen', () => {
  const c = celVan(52.2, 4.9);
  const fixes = Array.from({ length: 1200 }, (_, i) => ({ lat: c.lat + (i % 3) * 1e-6, lon: c.lon, accuracy: 8, ts: i * 3000 }));
  const b = bijdragenVanTeam(fixes, null);
  assert.equal(b.size, 1);
  const cel = b.get(c.sleutel);
  assert.ok(cel.n <= 360 && cel.n >= 300, `n=${cel.n}`);
  assert.equal(cel.gemeld[1], cel.n);
  assert.deepEqual(cel.gemeten, [0, 0, 0, 0, 0], 'zonder pad geen gemeten');
});

test('klokvenster, sprongen eruit, gemeld en gemeten per band', () => {
  const c = celVan(52.2, 4.9);
  const fixes = [
    { lat: c.lat, lon: c.lon, accuracy: 3, ts: 0 },
    { lat: c.lat, lon: c.lon, accuracy: 70, ts: 20_000 },
    { lat: c.lat + 0.01, lon: c.lon, accuracy: 4, ts: 30_000 }, // sprong van 1 km in 10 s
    { lat: c.lat, lon: c.lon + 10 * DLAT * 1.63, accuracy: 15, ts: 40_000 },
    { lat: c.lat, lon: c.lon, accuracy: 3, ts: 999_000 }, // buiten het venster
  ];
  const pad = [[c.lat - 0.001, c.lon], [c.lat + 0.001, c.lon]]; // noord-zuid door het midden
  const b = bijdragenVanTeam(fixes, pad, { van: 0, tot: 100_000 });
  assert.equal(b.size, 1);
  const cel = b.get(c.sleutel);
  assert.equal(cel.n, 3);
  assert.deepEqual(cel.gemeld, [1, 0, 1, 0, 1]);
  assert.deepEqual(cel.gemeten, [2, 1, 0, 0, 0]);
});

test('voegSamen telt een team per vak één keer; zichtbaar pas bij ≥ 3 bijdragen en ≥ 30 metingen', () => {
  const c = celVan(52.2, 4.9);
  const team = (n, start = 0) => bijdragenVanTeam(Array.from({ length: n }, (_, i) => ({ lat: c.lat, lon: c.lon, accuracy: 4, ts: start + i * 10_000 })), null);
  const cellen = new Map();
  voegSamen(cellen, team(20));
  assert.equal(cellen.get(c.sleutel).bijdragen, 1);
  assert.equal(cellen.get(c.sleutel).n, 20);
  voegSamen(cellen, team(20));
  const cel = cellen.get(c.sleutel);
  assert.equal(cel.bijdragen, 2);
  assert.equal(cel.n, 40);
  assert.equal(zichtbaar(cel), false, '2 bijdragen, 40 metingen: niet zichtbaar');
  voegSamen(cellen, team(1));
  assert.equal(cel.bijdragen, 3);
  assert.equal(zichtbaar(cel), true);
  assert.equal(zichtbaar({ bijdragen: 5, n: 29 }), false);
  assert.equal(zichtbaar({ bijdragen: 3, n: 30 }), true);
  assert.deepEqual(Object.keys(celVoorApi(cel)).sort(), ['gemeld', 'gemeten', 'lat', 'lon', 'n', 'p']);
  assert.equal(celVoorApi(cel).p, 3, 'p = aantal patrouille-bijdragen');
  assert.deepEqual(celVoorApi(cel).gemeld, [100, 0, 0, 0, 0]);
  assert.equal(celVoorApi(cel).gemeten, null);
});
