// Ronde 5 Taak 2 (I2, I3, I5, P3–P6): pure QR-logica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QR_DEFAULT, SOORTEN_SCAN, WISSEL_MS, GPS_GRENS_M, SCAN_WINT_MS, LAATSTE_FIX_MS, qrSleutel, scanUrl, controleerCode,
  voorstelMinuten, beslisScan, qrInstellingen } from '../server/logic/qr.js';

test('constanten', () => {
  assert.deepEqual(QR_DEFAULT, { aan: false, codes: 'twee', minLooptijd: { aan: true, minuten: null }, gpsControle: { aan: true },
    wisselCode: { aan: false }, leidingScant: { aan: false } });
  assert.deepEqual(SOORTEN_SCAN, ['start', 'finish', 'startfinish', 'wissel', 'team']);
  assert.equal(WISSEL_MS, 30_000); assert.equal(GPS_GRENS_M, 50); assert.equal(SCAN_WINT_MS, 900_000); assert.equal(LAATSTE_FIX_MS, 120_000);
});

test('qrSleutel: stabiel, 16 tekens, verschilt per hike, soort en sleutel', () => {
  const a = qrSleutel('geheim', '1:start');
  assert.equal(a, qrSleutel('geheim', '1:start'));
  assert.match(a, /^[A-Za-z0-9_-]{16}$/);
  assert.notEqual(a, qrSleutel('geheim', '2:start'));
  assert.notEqual(a, qrSleutel('geheim', '1:finish'));
  assert.notEqual(a, qrSleutel('anders', '1:start'));
});

test('scanUrl + controleerCode', () => {
  const nu = 1_000_000_000;
  const t = Math.floor(nu / WISSEL_MS);
  const url = new URL(scanUrl('https://x.test', { hikeId: 3, soort: 'start', sleutel: 'S' }));
  assert.equal(url.pathname, '/scan');
  const k = url.searchParams.get('k');
  assert.equal(url.searchParams.get('h'), '3'); assert.equal(url.searchParams.get('s'), 'start');
  assert.ok(controleerCode({ sleutel: 'S', hikeId: 3, soort: 'start', k, nu }));
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 4, soort: 'start', k, nu }), 'andere hike');
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'finish', k, nu }), 'andere soort');
  assert.ok(!controleerCode({ sleutel: 'S2', hikeId: 3, soort: 'start', k, nu }), 'oude sleutel');
  const w = (tt) => new URL(scanUrl('https://x.test', { hikeId: 3, soort: 'wissel', sleutel: 'S', t: tt })).searchParams;
  for (const [tt, ok] of [[t, true], [t - 1, true], [t - 2, false], [t + 1, false]]) {
    assert.equal(controleerCode({ sleutel: 'S', hikeId: 3, soort: 'wissel', k: w(tt).get('k'), t: Number(w(tt).get('t')), nu }), ok, `t${tt - t}`);
  }
  const tm = new URL(scanUrl('https://x.test', { hikeId: 3, soort: 'team', sleutel: 'S', teamId: 7 })).searchParams;
  assert.equal(tm.get('team'), '7');
  assert.ok(controleerCode({ sleutel: 'S', hikeId: 3, soort: 'team', k: tm.get('k'), teamId: 7, nu }));
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'team', k: tm.get('k'), teamId: 8, nu }));
  assert.ok(!controleerCode({ sleutel: null, hikeId: 3, soort: 'start', k, nu }));
  assert.ok(!controleerCode({ sleutel: 'S', hikeId: 3, soort: 'start', k: undefined, nu }));
});

test('voorstelMinuten', () => {
  assert.equal(voorstelMinuten(4000), 40);
  assert.equal(voorstelMinuten(0), 5);
  assert.equal(voorstelMinuten(null), 5);
});

test('qrInstellingen: ontbreekt → uit; gedeeltelijk → aangevuld', () => {
  assert.equal(qrInstellingen({}).aan, false);
  const q = qrInstellingen({ qr: { aan: true, minLooptijd: { minuten: 30 } } });
  assert.equal(q.aan, true); assert.deepEqual(q.minLooptijd, { aan: true, minuten: 30 }); assert.equal(q.codes, 'twee');
});

const qr = (o = {}) => ({ ...QR_DEFAULT, aan: true, minLooptijd: { aan: true, minuten: 40 }, ...o });
const klok = (status, elapsedMs = 0) => ({ status, elapsedMs });
const base = { nu: 10_000_000, startBy: null, startAt: null, hitsSindsStart: 0, afstandM: null, accuracyM: null };

test('beslisScan: start en finish', () => {
  assert.deepEqual(beslisScan({ ...base, qr: qr(), soort: 'startfinish', klok: klok('not_started') }),
    { actie: 'start', resultaat: 'gestart', melding: null });
  assert.deepEqual(beslisScan({ ...base, qr: qr(), soort: 'startfinish', klok: klok('running', 3 * 60_000), startBy: 'qr', startAt: base.nu - 180_000 }),
    { actie: 'geen', resultaat: 'te_vroeg', melding: 'te_vroeg' });
  assert.deepEqual(beslisScan({ ...base, qr: qr({ minLooptijd: { aan: false, minuten: 40 } }), soort: 'startfinish', klok: klok('running', 3 * 60_000) }),
    { actie: 'stop', resultaat: 'gefinisht', melding: null });
  assert.equal(beslisScan({ ...base, qr: qr(), soort: 'finish', klok: klok('running', 50 * 60_000) }).actie, 'stop');
  assert.deepEqual(beslisScan({ ...base, qr: qr({ wisselCode: { aan: true } }), soort: 'finish', klok: klok('running', 50 * 60_000) }),
    { actie: 'geen', resultaat: 'finish_via_leiding', melding: null });
  assert.equal(beslisScan({ ...base, qr: qr({ leidingScant: { aan: true } }), soort: 'finish', klok: klok('running', 50 * 60_000) }).resultaat, 'finish_via_leiding');
  assert.equal(beslisScan({ ...base, qr: qr({ wisselCode: { aan: true } }), soort: 'wissel', klok: klok('running', 50 * 60_000) }).actie, 'stop');
  assert.equal(beslisScan({ ...base, qr: qr(), soort: 'finish', klok: klok('not_started') }).resultaat, 'niet_gestart');
  assert.equal(beslisScan({ ...base, qr: qr(), soort: 'finish', klok: klok('finished', 50 * 60_000) }).resultaat, 'al_gefinisht');
});

test('beslisScan: scan wint van een recente GPS-start', () => {
  const auto = (ago, hits = 0, by = 'auto') => beslisScan({ ...base, qr: qr(), soort: 'start', klok: klok('running', ago),
    startBy: by, startAt: base.nu - ago, hitsSindsStart: hits });
  assert.deepEqual(auto(10 * 60_000), { actie: 'vervang_start', resultaat: 'gestart', melding: null });
  assert.equal(auto(20 * 60_000).resultaat, 'al_gestart');
  assert.equal(auto(20 * 60_000).actie, 'geen');
  assert.equal(auto(10 * 60_000, 1).resultaat, 'al_gestart');
  assert.equal(auto(10 * 60_000, 0, 'Anna').resultaat, 'al_gestart');
  assert.equal(beslisScan({ ...base, qr: qr(), soort: 'start', klok: klok('running', 600_000), startBy: 'auto', startAt: base.nu - 600_000,
    alVervangen: true }).resultaat, 'al_gestart');
  // Eén code: startfinish na een valse GPS-start vervangt de start, ook met minimale looptijd uit.
  for (const o of [{}, { minLooptijd: { aan: false, minuten: 40 } }]) {
    assert.deepEqual(beslisScan({ ...base, qr: qr(o), soort: 'startfinish', klok: klok('running', 300_000), startBy: 'auto', startAt: base.nu - 300_000 }),
      { actie: 'vervang_start', resultaat: 'gestart', melding: null });
  }
  assert.equal(beslisScan({ ...base, qr: qr(), soort: 'startfinish', klok: klok('running', 300_000), startBy: 'auto', startAt: base.nu - 300_000,
    alVervangen: true }).resultaat, 'te_vroeg');
});

test('beslisScan: melding afstand', () => {
  const m = (afstandM, accuracyM, o = {}) => beslisScan({ ...base, qr: qr(o), soort: 'start', klok: klok('not_started'), afstandM, accuracyM }).melding;
  assert.equal(m(80, 20), 'afstand');
  assert.equal(m(80, 40), null);
  assert.equal(m(null, null), null);
  assert.equal(m(80, 20, { gpsControle: { aan: false } }), null);
});
