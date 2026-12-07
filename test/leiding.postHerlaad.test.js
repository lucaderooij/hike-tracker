// Eindreview ronde 6 (I2): een post-event herlaadt alleen /live-postvelden, nooit /tracks of de hele kaart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moetPostHerladen, pasPostVeldenToe, maakPostHerlaad } from '../public/js/leiding/postHerlaad.js';

test('twijfel, vervalt en waarschuwing herladen niet; aan, uit en bezoek wel', () => {
  for (const status of ['vertrek_twijfel', 'vertrek_vervalt', 'waarschuwing']) assert.equal(moetPostHerladen('postPauze', { status }), false);
  for (const status of ['aan', 'uit']) assert.equal(moetPostHerladen('postPauze', { status }), true);
  assert.equal(moetPostHerladen('postBezoek', {}), true);
});

test('alleen postvelden worden overgenomen; onveranderde teams niet teruggegeven', () => {
  const teams = new Map([[1, { id: 1, name: 'A', postHier: null, postPauzeMs: 0, lastFix: { x: 1 } }], [2, { id: 2, postHier: null, postPauzeMs: 0 }]]);
  const anders = pasPostVeldenToe(teams, [{ id: 1, name: 'ANDERS', postHier: { checkpointId: 5 }, postPauzeMs: 60_000, lastFix: null },
    { id: 2, postHier: null, postPauzeMs: 0 }, { id: 9 }]);
  assert.deepEqual(anders.map((t) => t.id), [1]);
  assert.deepEqual(teams.get(1).postHier, { checkpointId: 5 }); assert.equal(teams.get(1).postPauzeMs, 60_000);
  assert.equal(teams.get(1).name, 'A'); assert.deepEqual(teams.get(1).lastFix, { x: 1 });
});

test('gedrosseld: vier events → één /live-verzoek', async () => {
  let n = 0, toegepast = 0; const timers = [];
  const h = maakPostHerlaad({ haalLive: async () => { n++; return { teams: [] }; }, pasToe: () => { toegepast++; },
    zetTimer: (f) => { timers.push(f); return timers.length; }, wisTimer: (id) => { if (id) timers[id - 1] = null; } });
  for (let i = 0; i < 4; i++) h.later();
  for (const f of timers) if (f) await f();
  assert.equal(n, 1); assert.equal(toegepast, 1);
});

test('main.js: post-events gebruiken de lichte herlaad (geen load(), dus geen /tracks en geen mapApi.reset)', () => {
  const src = readFileSync(new URL('../public/js/leiding/main.js', import.meta.url), 'utf8');
  const blok = src.slice(src.indexOf("socket.on('postBezoek'"), src.indexOf("for (const evt of ['alert'"));
  assert.ok(blok.length > 0);
  assert.doesNotMatch(blok, /\bload\b|tracks|reset/);
  assert.match(blok, /postHerlaad\.later\(\)/);
  assert.match(src, /maakPostHerlaad\(/);
  const herlaad = src.slice(src.indexOf('maakPostHerlaad('), src.indexOf('maakPostHerlaad(') + 600);
  assert.doesNotMatch(herlaad, /\/tracks|mapApi\.reset/);
});
