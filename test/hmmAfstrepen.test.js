// Ronde 4 Taak 8: prototype HMM-afstrepen (scripts/onderzoek/hmm-afstrepen.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bereidGraaf, beslis, hmmAfstrepen, HMM } from '../scripts/onderzoek/hmm-afstrepen.js';

const LAT0 = 52.25, LON0 = 4.9, M = 111_195, K = Math.cos((LAT0 * Math.PI) / 180);
const ll = (x, y) => [LAT0 + y / M, LON0 + x / (M * K)];
/** Graaf uit lijnen van punten in meters: elke lijn wordt een reeks knopen; gedeelde punten (zelfde x,y) zijn één knoop. */
function graaf(lijnen) {
  const nodes = [], idx = new Map(), edges = [];
  const knoop = ([x, y]) => { const k = `${x},${y}`; if (!idx.has(k)) { idx.set(k, nodes.length); nodes.push(ll(x, y)); } return idx.get(k); };
  for (const l of lijnen) for (let i = 1; i < l.length; i++) edges.push([knoop(l[i - 1]), knoop(l[i]), Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])]);
  return { nodes, edges };
}
const rij = (x0, x1, y, stap = 50) => { const p = []; for (let x = x0; x <= x1; x += stap) p.push([x, y]); return p; };
const fix = (x, y, t) => { const [lat, lon] = ll(x, y); return { lat, lon, ts: t * 1000, rcv: t * 1000 + 2000, accuracy: 10 }; };
const randOp = (G, c) => G.gangRS[c.e];

test('fixes over de rijbaan naast de stoep (route) matchen op dezelfde gang en strepen het checkpoint af', () => {
  // route = stoep op y=0; rijbaan op y=7 ernaast (zelfde gang); een andere weg op y=30 (géén gang); zijpad naar het zuiden bij x=150
  const stoep = rij(0, 300, 0), rijbaan = rij(0, 300, 7), ander = rij(0, 300, 30);
  const g = graaf([stoep, rijbaan, ander, [[0, 0], [0, 7], [0, 30]], [[300, 0], [300, 7], [300, 30]], [[150, 0], [150, -60]]]);
  const G = bereidGraaf(g, stoep.map(([x, y]) => ll(x, y)));
  // patrouille loopt over de rijbaan (y=7, kleine ruis), 1,3 m/s, fix elke 8 s
  const fixes = []; for (let t = 0, x = 0; x <= 300; t += 8, x += 10.4) fixes.push(fix(x, 7 + ((t / 8) % 3) - 1, t));
  const b = beslis(G, fixes, { gang: true });
  const st = b.stappen.map((s, k) => s.cands[b.achteraf.st[k]]);
  assert.ok(st.length > 20);
  assert.ok(st.every((c) => randOp(G, c) >= 0), 'elk gematcht punt ligt in de gang van de route');
  assert.ok(st.every((c) => Math.abs(g.nodes[c.a][0] - ll(0, 30)[0]) > 1e-6), 'nooit op de andere weg (30 m)');
  const r = hmmAfstrepen(G, fixes, [{ seq: 1, lat: ll(150, 0)[0], lon: ll(150, 0)[1] }], { gang: true });
  for (const m of ['achteraf', 'live30', 'live60', 'live120']) assert.deepEqual(r[m].map((h) => h.seq), [1], m);
  // live: beslist pas als er een fix ≥ L s later binnen is
  const tPass = (150 / 10.4) * 8 * 1000;
  assert.ok(r.live60[0].at >= tPass + 60_000 - 8000, 'live60 streept af na ± 60 s');
  assert.ok(Math.abs(r.achteraf[0].at - tPass) <= 16_000, 'achteraf: tijd van de passage');
});

test('een stuk van 100 m door een weiland wordt niet naar een weg op 80 m getrokken (offroad-toestand)', () => {
  const weg = rij(0, 400, 0);
  const g = graaf([weg]);
  const G = bereidGraaf(g, weg.map(([x, y]) => ll(x, y)));
  const fixes = []; let t = 0;
  // over de weg tot x=90, dan schuin het weiland in (via y=20…60), 100 m door het weiland op y=80, schuin terug, verder over de weg
  for (let x = 0; x <= 90; x += 10) fixes.push(fix(x, 0, (t += 8)));
  for (const y of [20, 40, 60]) fixes.push(fix(95, y, (t += 15)));
  const weiland = [];
  for (let x = 100; x <= 200; x += 10) { const f = fix(x + (x - 100) / 50, 80, (t += 8)); fixes.push(f); weiland.push(f.ts); }
  for (const y of [60, 40, 20]) fixes.push(fix(205, y, (t += 15)));
  for (let x = 210; x <= 300; x += 10) fixes.push(fix(x, 0, (t += 8)));
  const cp = [{ seq: 1, lat: ll(150, 0)[0], lon: ll(150, 0)[1] }];
  const b = beslis(G, fixes, { gang: true, offroad: true });
  const inWeiland = b.stappen.map((s, k) => ({ s, k })).filter(({ s }) => weiland.includes(s.ts));
  assert.equal(inWeiland.length, 11);
  for (const m of ['achteraf', 'live30', 'live60', 'live120'])
    assert.ok(inWeiland.every(({ s, k }) => b[m].st[k] === s.cands.length), `${m}: alle weilandpunten buiten het wegennet`);
  const r = hmmAfstrepen(G, fixes, cp, { gang: true, offroad: true });
  for (const m of ['achteraf', 'live30', 'live60', 'live120']) assert.deepEqual(r[m], [], `${m}: checkpoint op de weg niet afgestreept`);
  // ter vergelijking: zonder offroad-toestand maar met dezelfde zoekstraal wordt het weiland wél op de weg gedrukt
  const zonder = hmmAfstrepen(G, fixes, cp, { gang: true, P: { ...HMM, SEARCH_M: HMM.OFF_SEARCH_M } });
  assert.deepEqual(zonder.achteraf.map((h) => h.seq), [1]);
});

test('zonder wegennet geeft het prototype null (aanroeper valt terug op het huidige gedrag)', () => {
  assert.equal(bereidGraaf({ nodes: [], edges: [] }, []), null);
  assert.equal(hmmAfstrepen(null, [], []), null);
});

test('adapter: een triviale beslisregel (= de hits van de live referentie) geeft exact de telling van de bank', async () => {
  const { draaiJob } = await import('../scripts/simulatie/run.js');
  const { VARIANTEN, ruimVariantenOp } = await import('../scripts/simulatie/varianten.js');
  const { hmmJob } = await import('../scripts/onderzoek/hmm-bank.js');
  try {
    for (const [gebied, padNr, seed] of [['veluwe', 4, 2], ['rotterdam', 1, 1]]) {
      const job = { gebied, padNr, seed, klassen: ['T3', 'T5'] };
      const bank = await draaiJob({ ...job, varianten: { uit: VARIANTEN.uit } });
      const adapter = await hmmJob({ ...job, refs: ['uit'], varianten: [] });
      assert.equal(adapter.length, bank.length);
      bank.forEach((b, i) => {
        const zonder = ({ ms, vt, ...x }) => x; // rekentijd verschilt per run; vt (vertragingen) bestaat alleen in de adapter
        const a = adapter[i];
        assert.deepEqual(zonder(a.v.uit), zonder(b.v.uit), `${gebied} pad ${padNr} ${b.klasse}`);
        assert.equal(a.ws, b.ws);
        assert.deepEqual(a.cpSeq, b.cpSeq);
      });
    }
  } finally { ruimVariantenOp(); }
});
