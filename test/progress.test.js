import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeProgress, applyOverrides, statusesFrom, hitSortKeys, detectHits, MAX_SPEED_MPS, PROGRESS_SLACK_M, inProgressWindow } from '../server/logic/progress.js';
import { routeIndex, matchProgress, passageCandidates, distToRouteM } from '../server/geo/route.js';

test('consecutive hits', () => {
  assert.deepEqual(computeProgress(5, [0, 1, 2]), {
    statuses: ['hit', 'hit', 'hit', 'pending', 'pending'], lastHit: 2,
  });
});
test('skip approved after 3 in a row', () => {
  const { statuses } = computeProgress(6, [0, 3, 4, 5]);
  assert.deepEqual(statuses, ['hit', 'skipped_approved', 'skipped_approved', 'hit', 'hit', 'hit']);
});
test('skip stays open with only 2 in a row', () => {
  const { statuses, lastHit } = computeProgress(6, [0, 3, 4]);
  assert.deepEqual(statuses, ['hit', 'skipped_open', 'skipped_open', 'hit', 'hit', 'pending']);
  assert.equal(lastHit, 4);
});
test('new gap rejects open skips', () => {
  const { statuses } = computeProgress(9, [0, 3, 6, 7, 8]);
  assert.deepEqual(statuses, ['hit', 'rejected', 'rejected', 'hit', 'skipped_approved', 'skipped_approved', 'hit', 'hit', 'hit']);
});
test('going back does not count', () => {
  const { statuses, lastHit } = computeProgress(5, [2, 1]);
  assert.equal(statuses[1], 'skipped_open');
  assert.equal(lastHit, 2);
});
test('first hit on seq 2 opens 0,1', () => {
  const { statuses } = computeProgress(4, [2]);
  assert.deepEqual(statuses, ['skipped_open', 'skipped_open', 'hit', 'pending']);
});
test('out of range seqs ignored, input not mutated', () => {
  const hits = [0, 9, -1];
  assert.deepEqual(computeProgress(2, hits).statuses, ['hit', 'pending']);
  assert.deepEqual(hits, [0, 9, -1]);
});
test('applyOverrides wins', () => {
  const s = ['hit', 'skipped_open', 'pending'];
  assert.deepEqual(applyOverrides(s, new Map([[1, 'hit']])), ['hit', 'hit', 'pending']);
  assert.equal(s[1], 'skipped_open');
});

const LAT = 52.25, LON = 4.95;
const mLat = 1 / 111195, mLon = 1 / (111195 * Math.cos(LAT * Math.PI / 180));
const at = (n, e, accuracy = 5) => ({ lat: LAT + n * mLat, lon: LON + e * mLon, accuracy, ts: 0 });
const cp = (seq, n, e) => ({ seq, ...at(n, e) });
const base = { radiusM: 15, lookahead: 8, maxAccuracyM: 50 };

test('detectHits: segment passes within 8 m though endpoints 30 m away', () => {
  const r = detectHits({ ...base, prev: at(0, -30), curr: at(0, 30), checkpoints: [cp(0, 8, 0)], lastHit: -1 });
  assert.deepEqual(r, [0]);
  // point distance only when prev missing
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 30), checkpoints: [cp(0, 8, 0)], lastHit: -1 }), []);
  // prev unusable (bad accuracy) -> point distance
  assert.deepEqual(detectHits({ ...base, prev: at(0, -30, 80), curr: at(0, 30), checkpoints: [cp(0, 8, 0)], lastHit: -1 }), []);
});
test('detectHits: bad accuracy -> []', () => {
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 0, 60), checkpoints: [cp(0, 0, 0)], lastHit: -1 }), []);
});
test('detectHits: outside lookahead not hit', () => {
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 0), checkpoints: [cp(12, 1, 0)], lastHit: 2 }), []);
});
test('detectHits: 4 and 5 both in range -> [4,5]', () => {
  const cps = [cp(3, 500, 0), cp(4, 2, 0), cp(5, -2, 0), cp(6, 500, 0)];
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 0), checkpoints: cps, lastHit: 3 }), [4, 5]);
});
test('detectHits: 4 and 6 in range -> [4]', () => {
  const cps = [cp(4, 2, 0), cp(5, 500, 0), cp(6, -2, 0)];
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 0), checkpoints: cps, lastHit: 3 }), [4]);
});

test('R15 gate: far-ahead checkpoint blocked early, allowed later', () => {
  const far = { ...cp(3, 0, 0), routeDistanceM: 900 };
  const args = { ...base, prev: at(0, -20), checkpoints: [far], lastHit: 2, lastHitDistanceM: 300, lastHitAt: 1_000_000 };
  assert.deepEqual(detectHits({ ...args, curr: { ...at(0, 20), ts: 1_000_000 + 60_000 } }), []);
  const okMs = ((600 - PROGRESS_SLACK_M) / MAX_SPEED_MPS) * 1000;
  assert.deepEqual(detectHits({ ...args, curr: { ...at(0, 20), ts: 1_000_000 + okMs } }), [3]);
  // vóór de eerste hit: referentie 0 m op refAt
  const first = { ...base, prev: at(0, -20), checkpoints: [{ ...cp(0, 0, 0), routeDistanceM: 500 }], lastHit: -1, refAt: 0 };
  assert.deepEqual(detectHits({ ...first, curr: { ...at(0, 20), ts: 10_000 } }), []);
  assert.deepEqual(detectHits({ ...first, curr: { ...at(0, 20), ts: 200_000 } }), [0]);
  // zonder referentie: geen poort (bestaand gedrag)
  assert.deepEqual(detectHits({ ...base, prev: at(0, -20), curr: at(0, 20), checkpoints: [{ ...cp(0, 0, 0), routeDistanceM: 5000 }], lastHit: -1 }), [0]);
});

test('R17: progress window replaces the time gate for matched fixes; hitRadiusM per checkpoint', () => {
  const c = { ...cp(5, 0, 0), routeDistanceM: 900 };
  const args = { ...base, prev: at(0, -20), curr: { ...at(0, 20), ts: 1000 }, checkpoints: [c], lastHit: 4,
    lastHitDistanceM: 100, lastHitAt: 0, refAt: 0 };
  assert.deepEqual(detectHits(args), []); // tijdpoort (geen match)
  assert.deepEqual(detectHits({ ...args, progressPrev: 880, progressCurr: 890 }), [5]); // in venster, geen tijdpoort
  assert.deepEqual(detectHits({ ...args, progressPrev: 300, progressCurr: 310 }), []); // buiten venster
  assert.deepEqual(detectHits({ ...args, progressPrev: 300, progressCurr: 310, progressWindowM: 600 }), [5]);
  const far = { ...cp(0, 20, 0), routeDistanceM: 10 };
  const a2 = { ...base, prev: at(0, -20), curr: at(0, 20), lastHit: -1 };
  assert.deepEqual(detectHits({ ...a2, checkpoints: [far] }), []);
  assert.deepEqual(detectHits({ ...a2, checkpoints: [{ ...far, hitRadiusM: 25 }] }), [0]);
  assert.equal(inProgressWindow({ routeDistanceM: 50 }, { progressPrev: 100, progressCurr: 200, progressWindowM: 40 }), false);
  assert.equal(inProgressWindow({ routeDistanceM: 240 }, { progressPrev: 100, progressCurr: 200, progressWindowM: 40 }), true);
});

test('R17: matchProgress takes the smallest passage >= P - 20 m', () => {
  // heen (e=0) en terug (e=7) langs dezelfde lijn, 1000 m elk
  const route = [at(0, 0), at(1000, 0), at(1000, 7), at(0, 7)];
  const idx = routeIndex(route);
  const p = at(300, 3);
  assert.ok(Math.abs(matchProgress(idx, p, 0) - 300) < 2);
  assert.ok(Math.abs(matchProgress(idx, p, 900) - 1707) < 3);
  assert.equal(matchProgress(idx, at(300, 200), 0), null);
  assert.equal(passageCandidates(idx, p, 25).length, 2);
  assert.ok(Math.abs(distToRouteM(idx, at(500, 30)) - 23) < 1);
});

// Uitbreiding Taak 13: gedeelde statusafleiding (progressOf en statusTimeline).
test('statusesFrom: hits gesorteerd op at,id + overrides', () => {
  const hits = [{ id: 2, checkpointSeq: 1, at: 100 }, { id: 1, checkpointSeq: 0, at: 100 }, { id: 3, checkpointSeq: 3, at: 50 }];
  // volgorde op (at,id): seq 3, 0, 1 → 0 en 1 genegeerd (≤ lastHit)
  assert.deepEqual(statusesFrom({ count: 4, hits, overrides: [] }), ['skipped_open', 'skipped_open', 'skipped_open', 'hit']);
  assert.deepEqual(statusesFrom({ count: 2, hits: [{ id: 1, checkpointSeq: 0, at: 1 }], overrides: [{ checkpointSeq: 1, status: 'rejected', at: 5 }] }),
    ['hit', 'rejected']);
});

// Na ronde 3 (opdracht D): gpsAdaptief — straalExtra(a) bovenop radiusM / hitRadiusM.
import { extraStraal } from '../server/logic/adaptief.js';
const AD = { radiusM: 15, gpsAdaptief: true };
const ex = (a) => extraStraal(a, AD);
// De extra straal geldt alleen voor gematchte fixes (vensterregel); M = gematcht, rond routemeter 0.
const M = { progressPrev: 0, progressCurr: 0, progressWindowM: 40 };
test('gpsAdaptief: a = 25 op 20 m strepen af (uit: niet); a = 5 op 20 m niet; nooit verder dan rMax (25 m)', () => {
  const c = [{ ...cp(0, 0, 0), routeDistanceM: 0 }];
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 20, 25), checkpoints: c, lastHit: -1, straalExtra: ex }), [0]);
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 20, 25), checkpoints: c, lastHit: -1 }), []);
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 20, 5), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 24, 45), checkpoints: c, lastHit: -1, straalExtra: ex }), [0]);
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 27, 45), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
  // a boven maxAccuracyM telt nooit
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 1, 60), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
});
test('gpsAdaptief: niet gematchte fix (tijdpoort-terugval) krijgt géén extra straal', () => {
  const c = [cp(0, 0, 0)];
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 20, 25), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 14, 25), checkpoints: c, lastHit: -1, straalExtra: ex }), [0]);
});
test('gpsAdaptief: segment — nauwkeurigheid op het punt van het segment dat het dichtst bij het checkpoint ligt (geïnterpoleerd)', () => {
  const c = [{ ...cp(0, 0, 0), routeDistanceM: 0 }];
  // segment op 19 m langs het checkpoint; midden: a = (5 + 25) / 2 = 15 → straal 20 → hit
  assert.deepEqual(detectHits({ ...base, ...M, prev: at(-30, 19, 5), curr: at(30, 19, 25), checkpoints: c, lastHit: -1, straalExtra: ex }), [0]);
  // dichtste punt vlak bij de nauwkeurige prev (a ≈ 5): geen extra → geen hit (met "grootste a" wel)
  assert.deepEqual(detectHits({ ...base, ...M, prev: at(0, 20, 5), curr: at(60, 20, 25), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
  assert.deepEqual(detectHits({ ...base, ...M, prev: at(-30, 20, 5), curr: at(30, 20, 5), checkpoints: c, lastHit: -1, straalExtra: ex }), []);
});
test('gpsAdaptief: extra komt bovenop een eigen hitRadiusM; vensterregel blijft gelden', () => {
  const c = [{ ...cp(0, 0, 0), hitRadiusM: 20, routeDistanceM: 0 }];
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 28, 20), checkpoints: c, lastHit: -1, straalExtra: ex }), [0]);
  assert.deepEqual(detectHits({ ...base, ...M, prev: null, curr: at(0, 28, 20), checkpoints: c, lastHit: -1 }), []);
  const w = [{ ...cp(0, 0, 0), routeDistanceM: 500 }];
  assert.deepEqual(detectHits({ ...base, prev: null, curr: at(0, 20, 25), checkpoints: w, lastHit: -1, straalExtra: ex,
    progressPrev: 100, progressCurr: 120, progressWindowM: 40 }), []);
});

// Ronde 5 Taak 8: voorstel-hits sorteren vóór de vroegste latere hit met een hoger seq.
test('statusesFrom: late voorstel-hit op seq 3 na live hit op seq 4 → seq 3 hit', () => {
  const live = [0, 1, 2, 4].map((s, i) => ({ id: i + 1, checkpointSeq: s, at: (s + 1) * 100, bron: null }));
  const hits = [...live, { id: 9, checkpointSeq: 3, at: 600, bron: 'voorstel' }];
  assert.deepEqual(statusesFrom({ count: 5, hits, overrides: [] }), ['hit', 'hit', 'hit', 'hit', 'hit']);
});

test('statusesFrom: twee late voorstellen (seq 3 en 4) na live seq 5, in beide id-volgordes → beide hit', () => {
  const live = [0, 1, 2, 5].map((s, i) => ({ id: i + 1, checkpointSeq: s, at: (s + 1) * 100, bron: null }));
  for (const [a, b] of [[10, 11], [11, 10]]) {
    const hits = [...live, { id: a, checkpointSeq: 3, at: 700, bron: 'voorstel' }, { id: b, checkpointSeq: 4, at: 800, bron: 'voorstel' }];
    assert.deepEqual(statusesFrom({ count: 6, hits, overrides: [] }), Array(6).fill('hit'));
  }
});

test('statusesFrom: voorstel-hit die niet te laat is houdt zijn tijdsvolgorde', () => {
  const hits = [{ id: 1, checkpointSeq: 0, at: 100, bron: null }, { id: 2, checkpointSeq: 1, at: 200, bron: 'voorstel' },
    { id: 3, checkpointSeq: 2, at: 300, bron: null }];
  assert.deepEqual(statusesFrom({ count: 3, hits, overrides: [] }), ['hit', 'hit', 'hit']);
  // Voorstel op seq 2 vóór live seq 1 (tijd): sinds eindreview I-1 begrensd op na de live hit van seq 1 → alles hit.
  const h2 = [{ id: 1, checkpointSeq: 0, at: 100, bron: null }, { id: 2, checkpointSeq: 2, at: 150, bron: 'voorstel' },
    { id: 3, checkpointSeq: 1, at: 200, bron: null }];
  assert.deepEqual(statusesFrom({ count: 3, hits: h2, overrides: [] }), ['hit', 'hit', 'hit']);
});

test('statusesFrom: wegennet-hit krijgt geen voorstel-sortering', () => {
  const hits = [{ id: 1, checkpointSeq: 1, at: 100, bron: null }, { id: 2, checkpointSeq: 0, at: 200, bron: 'wegennet' }];
  assert.deepEqual(statusesFrom({ count: 2, hits, overrides: [] }), ['skipped_open', 'hit']);
});

test('bronnenVan: bron alleen bij status hit zonder override en zonder live hit op dat seq', async () => {
  const { bronnenVan } = await import('../server/logic/progress.js');
  const hits = [{ checkpointSeq: 0, bron: null }, { checkpointSeq: 1, bron: 'voorstel' }, { checkpointSeq: 2, bron: 'voorstel' }, { checkpointSeq: 3, bron: 'wegennet' }];
  assert.deepEqual(bronnenVan(['hit', 'hit', 'hit', 'pending'], hits, [{ checkpointSeq: 2, status: 'hit' }]), [null, 'voorstel', null, null]);
});

// Eindreview ronde 5 (I-1): een voorstel-hit sorteert nooit vóór de laatste live hit met een lager seq.
test('statusesFrom: voorstel seq 5 met tijd vóór alle live hits 0–4 → hit ×6', () => {
  const live = [0, 1, 2, 3, 4].map((s, i) => ({ id: i + 1, checkpointSeq: s, at: (s + 1) * 100, bron: null }));
  const hits = [...live, { id: 9, checkpointSeq: 5, at: 50, bron: 'voorstel' }];
  assert.deepEqual(statusesFrom({ count: 6, hits, overrides: [] }), Array(6).fill('hit'));
});

test('statusesFrom: voorstel seq 3 tussen live hit 0 en 1 (live 0,1,2,4–7) → 1, 2 en 3 hit', () => {
  const live = [0, 1, 2, 4, 5, 6, 7].map((s, i) => ({ id: i + 1, checkpointSeq: s, at: (s + 1) * 100, bron: null }));
  const hits = [...live, { id: 9, checkpointSeq: 3, at: 150, bron: 'voorstel' }];
  assert.deepEqual(statusesFrom({ count: 8, hits, overrides: [] }), Array(8).fill('hit'));
});

test('hitSortKeys: conflict (live hits zelf niet op volgorde) → ondergrens wint', () => {
  // live seq 1 om 400 na live seq 3 om 300; voorstel seq 2 om 50. Bovengrens 299 < ondergrens 401 → 401.
  const hits = [
    { id: 1, checkpointSeq: 0, at: 100, bron: null }, { id: 2, checkpointSeq: 1, at: 400, bron: null },
    { id: 3, checkpointSeq: 3, at: 300, bron: null }, { id: 9, checkpointSeq: 2, at: 50, bron: 'voorstel' },
  ];
  assert.deepEqual(hitSortKeys(hits), [100, 400, 300, 401]);
  // Alleen de hitSortKeys-bewering (401) vangt een regressie; checkpoint 0 blijft ook met de oude sleutel (299) hit.
  assert.equal(statusesFrom({ count: 4, hits, overrides: [] })[0], 'hit');
});

// ---- Ronde 6 Taak 8 (J11, Q6): verplichte post ----
const H = (seq, at, extra = {}) => ({ id: at, checkpointSeq: seq, at, ...extra });
test('verplicht: hits ná een niet-bezochte verplichte post krijgen wacht_op_post; niets weg', () => {
  const hits = [H(0, 1), H(2, 3), H(3, 4)];
  const st = statusesFrom({ count: 5, hits, overrides: [], verplicht: new Map([[1, null]]) });
  assert.deepEqual(st, ['hit', 'skipped_open', 'wacht_op_post', 'wacht_op_post', 'pending']);
  assert.equal(hits.length, 3);
});
test('verplicht: bezocht (ook later) → de hits erna tellen weer, de post zelf gehaald', () => {
  const hits = [H(0, 1), H(2, 3), H(3, 4)];
  const st = statusesFrom({ count: 5, hits, overrides: [], verplicht: new Map([[1, 99]]) });
  assert.deepEqual(st, ['hit', 'hit', 'hit', 'hit', 'pending']);
});
test('verplicht: regel van drie op rij keurt de verplichte post nooit goed', () => {
  const hits = [H(0, 1), H(2, 3), H(3, 4), H(4, 5)];
  const zonder = statusesFrom({ count: 5, hits, overrides: [] });
  assert.equal(zonder[1], 'skipped_approved', 'gewoon checkpoint: zoals nu');
  const st = statusesFrom({ count: 5, hits, overrides: [{ checkpointSeq: 1, status: 'vrijgegeven' }], verplicht: new Map([[1, null]]) });
  assert.notEqual(st[1], 'skipped_approved');
  assert.notEqual(st[1], 'hit');
  assert.deepEqual(st.slice(2), ['hit', 'hit', 'hit'], 'vrijgegeven: de hits erna tellen');
});
test('verplicht: geen verplichte posten → zelfde uitkomst als voorheen', () => {
  const hits = [H(0, 1), H(2, 3), H(3, 4), H(4, 5)];
  assert.deepEqual(statusesFrom({ count: 5, hits, overrides: [], verplicht: new Map() }), statusesFrom({ count: 5, hits, overrides: [] }));
});

// Fixronde 1 Taak 8
test('verplicht: een bezochte post ná een niet-bezochte post wacht ook (geen hit)', () => {
  const hits = [H(0, 1), H(1, 2), H(3, 4), H(4, 5), H(5, 6), H(6, 7)];
  const st = statusesFrom({ count: 7, hits, overrides: [], verplicht: new Map([[2, null], [4, 5]]) });
  assert.deepEqual(st, ['hit', 'hit', 'skipped_open', 'wacht_op_post', 'wacht_op_post', 'wacht_op_post', 'wacht_op_post']);
});
test('verplicht: post bezocht zonder hit (QR) telt als hit voor drie-op-rij, net als een GPS-hit', () => {
  const hits = [0, 2, 3, 5, 6, 7].map((s, i) => H(s, (i + 1) * 10));
  const qr = statusesFrom({ count: 8, hits, overrides: [], verplicht: new Map([[4, 35]]) });
  const gps = statusesFrom({ count: 8, hits: [...hits, H(4, 35)], overrides: [], verplicht: new Map([[4, 35]]) });
  assert.equal(gps[1], 'skipped_approved');
  assert.deepEqual(qr, gps);
});
