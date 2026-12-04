import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkedDistanceM, teamDistanceM } from '../server/logic/distance.js';

// Deterministische ruis (mulberry32 + Box-Muller).
function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return (sigma) => sigma * Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}
const M_LAT = 111_195; // m per graad breedte
const LAT0 = 52.25, LON0 = 4.95, M_LON = M_LAT * Math.cos(LAT0 * Math.PI / 180);
const at = (north, east, ts, accuracy = 5) => ({ lat: LAT0 + north / M_LAT, lon: LON0 + east / M_LON, ts, accuracy });
const T0 = 1_700_000_000_000;
const near = (d, m, tol = 5) => assert.ok(Math.abs(d - m) <= tol, `${d} ≉ ${m}`);
/** Voegt 1 min stilstaan (zelfde positie) vóór de eerste en na de laatste fix toe. */
const still = (fx) => [...[6, 5, 4, 3, 2, 1].map((k) => ({ ...fx[0], ts: fx[0].ts - k * 10_000 })), ...fx,
  ...[1, 2, 3, 4, 5, 6].map((k) => ({ ...fx.at(-1), ts: fx.at(-1).ts + k * 10_000 }))];

test('rechte lijn 1000 m met ruis σ 3 m → 970–1030 m', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const n = rng(seed), fixes = [];
    for (let i = 0; i <= 200; i++) fixes.push(at(i * 5 + n(3), n(3), T0 + i * 4000)); // 1,25 m/s
    const d = walkedDistanceM(fixes, { maxAccuracyM: 50 });
    assert.ok(d >= 970 && d <= 1030, `seed ${seed}: ${d}`);
  }
});

test('10 min stilstaan met ruis σ 5 m → < 20 m', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const n = rng(seed), fixes = [];
    for (let i = 0; i < 120; i++) fixes.push(at(n(5), n(5), T0 + i * 5000, 8));
    const d = walkedDistanceM(fixes, { maxAccuracyM: 50 });
    assert.ok(d < 20, `seed ${seed}: ${d}`);
  }
});

test('één sprong van 300 m in 3 s telt niet', () => {
  const fixes = [];
  for (let i = 0; i <= 20; i++) fixes.push(at(i * 10, 0, T0 + i * 8000));
  fixes.splice(11, 0, at(100, 300, T0 + 10 * 8000 + 3000)); // uitschieter
  // Met stilstaan aan begin en eind (zoals op start/finish) is het randeffect van het dempen weg.
  near(walkedDistanceM(still(fixes), { maxAccuracyM: 50 }), 200);
  assert.equal(walkedDistanceM(fixes.filter((_, i) => i !== 11), { maxAccuracyM: 50 }), walkedDistanceM(fixes, { maxAccuracyM: 50 }));
});

test('fixes vóór klokstart (en na klokstop) tellen niet', () => {
  const fixes = [];
  for (let i = 0; i <= 30; i++) fixes.push(at(i * 10, 0, T0 + i * 8000));
  const s = still(fixes);
  near(walkedDistanceM(s, { maxAccuracyM: 50 }), 300);
  near(walkedDistanceM(s, { maxAccuracyM: 50, fromTs: T0 + 10 * 8000 }), 200);
  near(walkedDistanceM(s, { maxAccuracyM: 50, fromTs: T0 + 10 * 8000, toTs: T0 + 20 * 8000 }), 100);
});

test('onnauwkeurige fixes (> min(maxAccuracyM, 25)) tellen niet', () => {
  const fixes = [at(0, 0, T0), at(100, 100, T0 + 100_000, 30), at(200, 0, T0 + 200_000)];
  near(walkedDistanceM(fixes, { maxAccuracyM: 50 }), 200);
  assert.equal(walkedDistanceM([at(0, 0, T0, 20), at(100, 0, T0 + 100_000, 20)], { maxAccuracyM: 15 }), 0);
});

test('teamDistanceM: venster [klokstart, klokstop], zonder start alle fixes', () => {
  const fixes = [];
  for (let i = 0; i <= 30; i++) fixes.push(at(i * 10, 0, T0 + i * 8000));
  fixes.splice(0, fixes.length, ...still(fixes));
  near(teamDistanceM(fixes, [], { maxAccuracyM: 50 }, T0 + 1e6), 300);
  const ev = [{ type: 'start', at: T0 + 80_000 }, { type: 'stop', at: T0 + 160_000 }];
  near(teamDistanceM(fixes, ev, { maxAccuracyM: 50 }, T0 + 1e6), 100);
});

// Uitbreiding Taak 14 review: bochten, uitschieters na een gat en als eerste fix, terugval buiten het klokvenster.
// 20 benen van 50 m met 90°-bochten (1000 m), fix elke 3 s; v m/s, fase = startafstand langs het spoor, ruis σ (vaste seed).
const zigzag = (v, phase, sigma, seed = 7) => {
  const corners = [[0, 0]], n = rng(seed);
  for (let k = 0; k < 20; k++) { const [a, b] = corners.at(-1); corners.push(k % 2 ? [a, b + 50] : [a + 50, b]); }
  const pos = (s) => { const k = Math.min(19, Math.floor(s / 50)), f = (s - k * 50) / 50, [a, b] = [corners[k], corners[k + 1]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const fixes = [];
  let ts = T0;
  for (let s = phase; s < 1000; s += v * 3, ts += 3000) { const [p, q] = pos(s); fixes.push(at(p + n(sigma), q + n(sigma), ts)); }
  const [p, q] = pos(1000); fixes.push(at(p + n(sigma), q + n(sigma), ts));
  return fixes;
};

// Ondergrens zonder ruis 95 % (gemeten 96,7–97,5 %); met ruis σ 2 m 91 % (gemeten 92,1–94,4 %): ruis maakt de mediaan
// in een bocht een gemiddelde, dat de bocht rondt (straal ≈ dempvenster). Zie DECISIONS.
for (const v of [0.8, 1.0, 1.25]) for (const phase of [0, 1.7]) for (const sigma of [0, 2]) {
  test(`bochten: 20 × 50 m met 90°-bochten, ${v} m/s, fase ${phase} m, σ ${sigma} → ${sigma ? 91 : 95}–103 %`, () => {
    const d = walkedDistanceM(still(zigzag(v, phase, sigma)), { maxAccuracyM: 50 });
    assert.ok(d >= (sigma ? 910 : 950) && d <= 1030, `${d}`);
  });
}

for (const v of [0.8, 1.0]) {
  test(`rechte lijn 1000 m met ruis σ 3 m bij ${v} m/s → 970–1030 m`, () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const n = rng(seed), fixes = [];
      for (let s = 0, ts = T0; s <= 1000; s += v * 3, ts += 3000) fixes.push(at(s + n(3), n(3), ts));
      const d = walkedDistanceM(fixes, { maxAccuracyM: 50 });
      assert.ok(d >= 970 && d <= 1030, `seed ${seed}: ${d}`);
    }
  });
}

test('uitschieter direct na een gat van 60 s telt niet', () => {
  const fixes = [];
  for (let i = 0; i <= 20; i++) fixes.push(at(i * 5, 0, T0 + i * 4000));
  const tGap = T0 + 20 * 4000 + 60_000;
  fixes.push(at(100 + 300, 0, tGap)); // 300 m te ver, maar binnen 6 m/s na het gat
  for (let i = 1; i <= 20; i++) fixes.push(at(100 + 75 + i * 5, 0, tGap + i * 4000));
  const clean = fixes.filter((_, i) => i !== 21);
  const d = walkedDistanceM(still(fixes), { maxAccuracyM: 50 });
  assert.ok(Math.abs(d - walkedDistanceM(still(clean), { maxAccuracyM: 50 })) <= 5, `${d}`);
  assert.ok(d < 300, `${d}`);
});

test('uitschieter als eerste fix vergiftigt het spoor niet', () => {
  const fixes = [at(300, 300, T0 - 3000)];
  for (let i = 0; i <= 40; i++) fixes.push(at(i * 5, 0, T0 + i * 4000));
  const d = walkedDistanceM(still(fixes), { maxAccuracyM: 50 });
  assert.ok(d >= 190 && d <= 205, `${d}`);
});

test('geen terugval bij een normale start: lopen vóór de klokstart telt niet, ook met maar 1 fix erna', () => {
  const fixes = [];
  for (let i = 0; i <= 150; i++) fixes.push(at(i * 4, 0, T0 + i * 4000)); // 10 min lopen vóór de start
  const startAt = T0 + 150 * 4000;
  fixes.push(at(600, 0, startAt + 3000));
  assert.ok(teamDistanceM(fixes, [{ type: 'start', at: startAt }], { maxAccuracyM: 50 }, startAt + 5000) <= 5);
});

test('terugval: klokvenster zonder fixes (klok achteraf gezet) → alle fixes', () => {
  const fixes = [];
  for (let i = 0; i <= 30; i++) fixes.push(at(i * 10, 0, T0 + i * 8000));
  const late = [{ type: 'start', at: T0 + 1e6 }, { type: 'stop', at: T0 + 2e6 }];
  near(teamDistanceM(still(fixes), late, { maxAccuracyM: 50 }, T0 + 3e6), 300);
});
