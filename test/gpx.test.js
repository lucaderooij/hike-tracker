import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGpx } from '../server/geo/gpx.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

test('trk met 2 segmenten: aaneengeschakeld, ontdubbeld, lengte > 0', () => {
  const r = parseGpx(fx('route-trk.gpx'));
  assert.equal(r.name, 'Trk route');
  assert.deepEqual(r.points, [
    { lat: 52.25, lon: 4.98 }, { lat: 52.251, lon: 4.981 },
    { lat: 52.252, lon: 4.982 }, { lat: 52.253, lon: 4.983 },
  ]);
  assert.ok(r.lengthM > 0);
});

test('rte/rtept werkt', () => {
  const r = parseGpx(fx('route-rte.gpx'));
  assert.equal(r.name, 'Rte route');
  assert.equal(r.points.length, 3);
  assert.equal(typeof r.points[0].lat, 'number');
  assert.ok(r.lengthM > 200 && r.lengthM < 300);
});

test('trk heeft voorrang boven rte', () => {
  const xml = `<gpx><rte><rtept lat="1" lon="1"/><rtept lat="1.001" lon="1"/></rte>
    <trk><trkseg><trkpt lat="2" lon="2"/><trkpt lat="2.001" lon="2"/></trkseg></trk></gpx>`;
  assert.equal(parseGpx(xml).points[0].lat, 2);
});

test('enkel trkpt (geen array) werkt', () => {
  const r = parseGpx('<gpx><trk><trkseg><trkpt lat="3" lon="4"/></trkseg></trk></gpx>');
  assert.deepEqual(r.points, [{ lat: 3, lon: 4 }]);
  assert.equal(r.lengthM, 0);
  assert.equal(r.name, null);
});

test('lege GPX gooit exacte tekst', () => {
  assert.throws(() => parseGpx('<?xml version="1.0"?><gpx version="1.1"></gpx>'), { message: 'GPX bevat geen route of track' });
  assert.throws(() => parseGpx('<gpx><wpt lat="1" lon="1"/></gpx>'), { message: 'GPX bevat geen route of track' });
});

test('ongeldig bestand gooit Ongeldig GPX-bestand', () => {
  for (const bad of ['dit is geen xml', '<gpx><trk></gpx>', '', '<html><body/></html>']) {
    assert.throws(() => parseGpx(bad), { message: 'Ongeldig GPX-bestand' }, bad);
  }
});

test('Komoot/Garmin-stijl export wordt ingelezen (wpt genegeerd)', () => {
  const r = parseGpx(fx('route-komoot.gpx'));
  assert.equal(r.name, 'Abcoude rondje');
  assert.equal(r.points.length, 3);
  assert.deepEqual(r.points[0], { lat: 52.2721, lon: 4.9698 });
  assert.ok(r.lengthM > 0);
});
