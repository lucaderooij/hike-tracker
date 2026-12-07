// Ronde 5 Taak 10: de gat-regel van het wegennet (HMM) als pure functie (scripts/onderzoek/hmm-gatregel.js).
// Geen afstrepen op een stuk dat de HMM overbrugt over een GPS-gat > HMM.GAP_MS, en niet vóór de eerste fix (pad 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bereidGraaf, beslis, HMM, HMM_VARIANTEN } from '../scripts/onderzoek/hmm-afstrepen.js';
import { gatRegel, strepenGat } from '../scripts/onderzoek/hmm-gatregel.js';

// rechte weg van 0 tot 600 m naar het oosten, knopen om de 50 m; route = de weg
const LAT = 52, K = 111195 * Math.cos((LAT * Math.PI) / 180);
const ll = (x) => [LAT, 5 + x / K];
const nodes = Array.from({ length: 13 }, (_, i) => ll(i * 50));
const edges = nodes.slice(1).map((_, i) => [i, i + 1, 50]);
// zijweg bij elk knooppunt zodat er kruispunten zijn
const G = bereidGraaf({ nodes, edges }, nodes);
const cp = (seq, x) => ({ seq, lat: LAT, lon: 5 + x / K });
const fix = (x, t) => ({ lat: LAT, lon: 5 + x / K, accuracy: 5, ts: 1e12 + t * 1000, rcv: 1e12 + t * 1000 });
const opts = { ...HMM_VARIANTEN['hmm+gang+offroad'] };
const hitsVoor = (fixes, cps, metGat) => {
  const b = beslis(G, fixes, { ...opts, vertragingen: [60] });
  const st = metGat ? gatRegel(b.stappen) : b.stappen.map((s) => ({ ...s, gat: false }));
  return strepenGat(G, st, b.live60, cps, opts).map((h) => h.seq);
};

test('een hit op een stuk dat de HMM overbrugt over een gat van 90 s verdwijnt', () => {
  // lopen 0 → 75 m, dan 90 s geen fix, verder vanaf 225 m (zelfde keten: hemelsbreed 150 m ≤ BREAK_M)
  const fixes = [];
  for (let t = 0, x = 0; x <= 75; t += 5, x += 7.5) fixes.push(fix(x, t));
  const t0 = fixes.at(-1).ts / 1000 - 1e9 + 90;
  for (let t = t0, x = 225; x <= 400; t += 5, x += 7.5) fixes.push(fix(x, t));
  const cps = [cp(0, 0), cp(1, 150), cp(2, 300)];
  assert.ok(hitsVoor(fixes, cps, false).includes(1), 'zonder gat-regel wordt cp 1 over het gat afgestreept');
  const met = hitsVoor(fixes, cps, true);
  assert.ok(!met.includes(1), 'met gat-regel niet');
  assert.ok(met.includes(0) && met.includes(2));
});

test('een hit vóór de eerste fix (de telefoon gaat onderweg aan) verdwijnt', () => {
  // de eerste stap krijgt gat: hij mag alleen zijn eigen punt afstrepen, nooit een stuk ervóór
  const fixes = [];
  for (let t = 0, x = 200; x <= 400; t += 5, x += 7.5) fixes.push(fix(x, t));
  const b = beslis(G, fixes, { ...opts, vertragingen: [60] });
  const st = gatRegel(b.stappen);
  assert.equal(st[0].gat, true);
  // een (kunstmatig) vorig stuk vóór de eerste fix: van 0 m naar het eerste punt
  st[0] = { ...st[0], legs: st[0].legs.map(() => [0, 1, 2, 3]), back: st[0].back.map(() => 0) };
  const hits = strepenGat(G, st, b.live60, [cp(0, 50), cp(1, 300)], opts).map((h) => h.seq);
  assert.deepEqual(hits, [1]);
});

test('een hit op een gewoon gematcht stuk blijft', () => {
  const fixes = [];
  for (let t = 0, x = 0; x <= 400; t += 5, x += 7.5) fixes.push(fix(x, t));
  const cps = [cp(0, 0), cp(1, 150), cp(2, 300)];
  assert.deepEqual(hitsVoor(fixes, cps, true), [0, 1, 2]);
  assert.deepEqual(hitsVoor(fixes, cps, false), [0, 1, 2]);
});

test('gatRegel is puur: de invoer verandert niet, gat alleen bij de eerste stap en bij Δt > GAP_MS', () => {
  const st = [{ ts: 0 }, { ts: 10_000 }, { ts: 10_000 + HMM.GAP_MS + 1 }, { ts: 20_000 + HMM.GAP_MS }];
  const uit = gatRegel(st);
  assert.deepEqual(uit.map((s) => s.gat), [true, false, true, false]);
  assert.equal(st[0].gat, undefined);
});
