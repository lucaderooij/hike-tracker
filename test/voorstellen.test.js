// Ronde 5 Taak 6: voorstellenVoorTeam (logica, zonder database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voorstellenVoorTeam, uitlegTekst, BULK_KANS } from '../server/logic/voorstellen.js';

const LAT0 = 52.25, LON0 = 4.9, M = 111_195, K = Math.cos((LAT0 * Math.PI) / 180);
const ll = (x, y) => ({ lat: LAT0 + y / M, lon: LON0 + x / (M * K) });
const T = Date.UTC(2026, 5, 6, 8);
/** Rechte weg langs y = dy, 1,3 m/s, fix elke 5 s. */
const spoor = ({ tot = 600, dy = 0, acc = 5, weg = () => false } = {}) => {
  const f = [];
  for (let i = 0, x = 0; x <= tot; i++, x += 6.5) if (!weg(x)) f.push({ ...ll(x, dy), ts: T + i * 5000, accuracy: acc });
  return f;
};
const cps = [100, 250, 400, 550].map((x, seq) => ({ seq, ...ll(x, 0) }));

test('alle checkpoints gepasseerd → voorstel voor elk, met kans, afstand en locaties', () => {
  const r = voorstellenVoorTeam({ cps, fixes: spoor() });
  assert.deepEqual(r.voorstellen.map((v) => v.seq), [0, 1, 2, 3]);
  assert.deepEqual(r.zonder, []);
  for (const v of r.voorstellen) { assert.ok(v.kans > BULK_KANS); assert.ok(v.afstandM < 2); assert.ok(v.locaties >= 3); assert.ok(v.at > T); }
});

test('een checkpoint met een live hit of een override krijgt geen voorstel (en staat niet in zonder)', () => {
  const r = voorstellenVoorTeam({ cps, fixes: spoor(), hits: [{ checkpointSeq: 1 }], overrides: [{ checkpointSeq: 2, status: 'rejected' }] });
  assert.deepEqual(r.voorstellen.map((v) => v.seq), [0, 3]);
  assert.deepEqual(r.zonder, []);
});

test('fixes buiten het klokvenster tellen niet mee', () => {
  const fixes = spoor();
  const tot = fixes.find((f) => f.lon > ll(300, 0).lon).ts; // klok gestopt na 300 m
  const r = voorstellenVoorTeam({ cps, fixes, klokVan: T, klokTot: tot });
  assert.deepEqual(r.voorstellen.map((v) => v.seq), [0, 1]);
  assert.deepEqual(r.zonder.map((z) => z.seq), [2, 3]);
  const r2 = voorstellenVoorTeam({ cps, fixes, klokVan: tot, klokTot: Infinity });
  assert.deepEqual(r2.voorstellen.map((v) => v.seq), [2, 3]);
});

test('een GPS-gat over een checkpoint geeft zonder "geen gegevens"', () => {
  const fixes = spoor({ weg: (x) => x > 300 && x < 500 }); // 200 m zonder fixes (> 120 s) over cp 2 (400 m)
  const r = voorstellenVoorTeam({ cps, fixes });
  assert.deepEqual(r.voorstellen.map((v) => v.seq), [0, 1, 3]);
  assert.deepEqual(r.zonder.map((z) => [z.seq, z.reden]), [[2, 'geen_gegevens']]);
  assert.deepEqual(voorstellenVoorTeam({ cps, fixes: [] }).zonder.map((z) => z.reden), ['geen_gegevens', 'geen_gegevens', 'geen_gegevens', 'geen_gegevens']);
});

test('een spoor dat 40 m wegblijft geeft "ver weg" met de kleinste afstand', () => {
  const r = voorstellenVoorTeam({ cps, fixes: spoor({ dy: 40 }) });
  assert.deepEqual(r.voorstellen, []);
  assert.deepEqual(r.zonder.map((z) => z.reden), ['ver_weg', 'ver_weg', 'ver_weg', 'ver_weg']);
  for (const z of r.zonder) assert.ok(Math.abs(z.dichtstbijM - 40) < 0.5, String(z.dichtstbijM));
});

test('uitleg: één regel met decimale komma', () => {
  assert.equal(uitlegTekst({ kans: 0.94, locaties: 3, afstandM: 8.04 }), 'kans 94 %, 3 locaties rond de passage, dichtstbij 8 m');
  assert.equal(uitlegTekst({ kans: 0.991, locaties: 1, afstandM: 2.46 }), 'kans 99 %, 1 locatie rond de passage, dichtstbij 2,5 m');
});
