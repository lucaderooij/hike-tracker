// Ronde 4 Taak 3: simulatiebank (scripts/simulatie). Fixtures, ruis, looppaden, eerlijkheid tussen varianten en verzendgaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OMGEVINGEN, laadOmgeving } from '../scripts/simulatie/omgevingen.js';
import { ruisVoor, SOORTEN } from '../scripts/simulatie/ruis.js';
import { verzendTijden, UPLOAD_S } from '../scripts/simulatie/netwerk.js';
import { maakPad } from '../scripts/simulatie/paden.js';
import { gebiedD, maakRun, draaiJob, draaiBank, tabel, T0 } from '../scripts/simulatie/run.js';
import { VARIANTEN, laadVariant } from '../scripts/simulatie/varianten.js';
import { rng, pct, lijn, draaiHike } from '../scripts/vergelijk-adaptief.js';
import { haversineM } from '../server/geo/geo.js';

test('elke fixture laadt: 15–25 checkpoints, gesloten rondroute van 4–6 km', () => {
  assert.equal(OMGEVINGEN.length, 7);
  for (const { naam } of OMGEVINGEN) {
    const o = laadOmgeving(naam);
    assert.ok(o.checkpoints.length >= 15 && o.checkpoints.length <= 25, `${naam}: ${o.checkpoints.length} checkpoints`);
    assert.ok(haversineM(o.route[0], o.route.at(-1)) < 1, `${naam}: route niet gesloten`);
    assert.ok(o.routeLengthM >= 4000 && o.routeLengthM <= 6000, `${naam}: ${Math.round(o.routeLengthM)} m`);
    assert.ok(o.wegen.elements.length > 50 && o.vlakken.length > 10, `${naam}: te weinig wegen of vlakken`);
    for (const v of o.vlakken) assert.ok(['bos', 'heide', 'weiland', 'water', 'bebouwing', 'hoogbouw'].includes(v.soort));
  }
});

test('ruis per omgeving (T2) valt binnen de bandbreedte: 68 %-fout en mediaan van de gemelde nauwkeurigheid, 10 000 trekkingen', () => {
  for (const [soort, s] of Object.entries(SOORTEN)) {
    const m = [], a = [];
    for (let i = 0; i < 100; i++) {
      const n = ruisVoor({ omgevingSoort: soort, telefoonKlasse: 'T2', rng: rng('test-ruis', soort, i) });
      for (let k = 0; k < 100; k++) { const f = n.fout(52, 5, k * 60); m.push(f.m); a.push(n.gemeld(f)); }
    }
    const p68 = pct(m, 0.68), med = pct(a, 0.5);
    assert.ok(p68 >= s.band[0] && p68 <= s.band[1], `${soort}: 68 % = ${p68.toFixed(1)} m, band ${s.band}`);
    assert.ok(med >= s.band[0] && med <= s.band[1], `${soort}: gemeld mediaan ${med.toFixed(1)} m, band ${s.band}`);
  }
  // klassen: T1 kleiner, T3 groter; T4/T5 melden × 0,5 / × 2
  const p = (k, wat) => { const xs = []; const n = ruisVoor({ omgevingSoort: 'dorp', telefoonKlasse: k, rng: rng('kl', k) });
    for (let i = 0; i < 3000; i++) { const f = n.fout(52, 5, i * 60); xs.push(wat === 'm' ? f.m : n.gemeld(f)); } return pct(xs, 0.5); };
  assert.ok(p('T1', 'm') < p('T2', 'm') && p('T2', 'm') < p('T3', 'm'));
  assert.ok(Math.abs(p('T4', 'a') / p('T2', 'a') - 0.5) < 0.1 && Math.abs(p('T5', 'a') / p('T2', 'a') - 2) < 0.3);
});

test('pad 3 volgt echt een weg uit de fixture 15–60 m naast de route', () => {
  let met = 0;
  for (const { naam } of OMGEVINGEN) {
    const D = gebiedD(naam);
    if (!D.ketens3.length) continue;
    met++;
    for (let seed = 1; seed <= 3; seed++) {
      const { info, pad } = maakPad(D, 3, rng('pad', naam, 3, seed));
      assert.equal(info.soort, 'echt');
      const k = D.ketens3.find((x) => x.s0 === info.s0 && x.s1 === info.s1);
      assert.ok(k && k.pts.every((q) => pad.pts.some((p) => p.x === q.x && p.y === q.y)), `${naam}: keten zit niet in het pad`);
      // de keten naast de route: elk punt ligt op een weg uit de fixture (≤ 1 m), de mediaanafstand tot de route is 15–60 m
      const Lk = lijn(k.pts); const afst = [];
      for (let s = 0; s <= Lk.length; s += 5) {
        const q = Lk.at(s); afst.push(D.R.afstTot(q));
        let opWeg = Infinity;
        for (const E of D.G.edges) opWeg = Math.min(opWeg, segAfst(q, D.G.xy[E.a], D.G.xy[E.b]));
        assert.ok(opWeg <= 1, `${naam} seed ${seed}: punt ${s} m ligt ${opWeg.toFixed(1)} m van elke weg`);
      }
      assert.ok(Lk.length >= 80, `${naam}: keten te kort`);
      const med = pct(afst, 0.5); assert.ok(med >= 15 && med <= 60, `${naam}: mediaan ${med}`);
    }
  }
  assert.ok(met >= 6, `pad 3 maar in ${met} van de 7 gebieden mogelijk`);
});

test('pad 7 (rijbaan/stoep) blijft binnen 12 m van de route; in Abcoude en Rotterdam over een echte weg', () => {
  for (const { naam } of OMGEVINGEN) {
    const D = gebiedD(naam);
    for (let seed = 1; seed <= 5; seed++) {
      const { pad, info } = maakPad(D, 7, rng('pad', naam, 7, seed));
      assert.ok(['echt', 'synthetisch'].includes(info.soort));
      for (let s = 0; s <= pad.length; s += 2) assert.ok(D.R.afstTot(pad.at(s)) <= 12, `${naam} seed ${seed}: ${D.R.afstTot(pad.at(s)).toFixed(1)} m`);
      if (naam === 'abcoude' || naam === 'rotterdam') assert.equal(info.soort, 'echt', naam);
    }
  }
});

test('eerlijk: zelfde seed → zelfde fixes en grondwaarheid, ongeacht de variant', async () => {
  const D = gebiedD('veluwe');
  const a = maakRun(D, 2, 7), b = maakRun(D, 2, 7);
  assert.deepEqual(a.wh, b.wh);
  assert.deepEqual(a.fixesVoor('T3'), b.fixesVoor('T3'));
  assert.notDeepEqual(a.fixesVoor('T3'), a.fixesVoor('T1')); // klasse verandert alleen de ruis
  assert.deepEqual(a.tijden, maakRun(D, 2, 7).tijden);
  const res = await draaiJob({ gebied: 'veluwe', padNr: 2, seed: 7, klassen: ['T2', 'T3'], varianten: VARIANTEN });
  for (const r of res) {
    const { uit, aan } = r.v;
    assert.equal(uit.TP + uit.FN, aan.TP + aan.FN); // zelfde echt gepasseerde checkpoints
    assert.equal(uit.FP + uit.TN, aan.FP + aan.TN); // zelfde echt niet-gepasseerde
    assert.equal(uit.onbeslist, aan.onbeslist);
    assert.equal(uit.n, aan.n); // zelfde aantal verstuurde fixes
  }
});

test('grondwaarheid klok en "van de route" hangt niet af van de instellingen van een variant', async () => {
  const varianten = { uit: VARIANTEN.uit, breed: { settings: { gpsAdaptief: false, startRadiusM: 120, offRouteM: 80 }, patch: null } };
  const [r] = await draaiJob({ gebied: 'abcoude', padNr: 2, seed: 2, klassen: ['T2'], varianten });
  const { uit, breed } = r.v;
  assert.ok(uit.startAt != null && breed.startAt != null && uit.startAt !== breed.startAt); // gemeten start verschilt echt
  assert.ok(Math.abs((uit.startAt - uit.start) - (breed.startAt - breed.start)) < 1e-9); // zelfde ware tStart
  assert.equal(uit.offWaar, breed.offWaar);
  assert.ok(uit.offWaar > 0);
});

test('een verzendgat levert dezelfde fixes, later in één batch', async () => {
  const fixes = Array.from({ length: 200 }, (_, i) => ({ t: i * 5, lat: 52, lon: 5 }));
  const zonder = verzendTijden(fixes, { r: rng('net-test'), t0: T0 });
  const met = verzendTijden(fixes, { gatOp: () => true, r: rng('net-test'), t0: T0 });
  assert.equal(zonder.gaten.length, 0);
  assert.ok(met.gaten.length >= 1);
  const g = met.gaten[0];
  const inGat = fixes.map((f, i) => i).filter((i) => fixes[i].t >= g.van && fixes[i].t < g.tot);
  assert.ok(inGat.length > 5);
  assert.equal(new Set(inGat.map((i) => met.rcv[i])).size, 1); // één batch
  for (const i of inGat) {
    assert.ok(met.rcv[i] >= T0 + g.tot * 1000 && met.rcv[i] <= T0 + (g.tot + UPLOAD_S + 1) * 1000);
    assert.ok(met.rcv[i] > zonder.rcv[i]);
  }
  for (let i = 0; i < fixes.length; i++) if (!inGat.includes(i) && fixes[i].t < g.van) assert.equal(met.rcv[i], zonder.rcv[i]);
  // de server krijgt met en zonder gat precies dezelfde fixes binnen
  const D = gebiedD('drouwenerzand');
  const run = maakRun(D, 1, 3); const f = run.fixesVoor('T2');
  assert.ok(run.gaten.length >= 1, 'Drouwenerzand: verwacht een verzendgat');
  const M = await laadVariant(VARIANTEN.uit);
  const normaal = f.map((x) => ({ ...x, rcv: T0 + (Math.floor((x.ts - T0) / 1000 / UPLOAD_S) + 1) * UPLOAD_S * 1000 + 1000 }));
  const opts = { route: D.route, routeLengthM: D.routeLengthM, cps: D.cps, settings: { gpsAdaptief: false } };
  const r1 = draaiHike(M, { ...opts, teams: [{ fixes: f }] })[0], r2 = draaiHike(M, { ...opts, teams: [{ fixes: normaal }] })[0];
  assert.equal(r1.opgeslagen, f.length); assert.equal(r2.opgeslagen, f.length);
});

test('draaiBank is reproduceerbaar en tabel() geeft de meetlat per groep', async () => {
  const opts = { varianten: ['uit', 'aan'], seeds: [1], deelset: { gebieden: ['krimpenerwaard'], klassen: ['T2'], paden: [1, 6] }, werkers: 1 };
  const zonderTijd = (rs) => JSON.stringify(rs, (k, v) => (k === 'ms' ? 0 : v));
  const a = await draaiBank(opts), b = await draaiBank(opts);
  assert.equal(a.length, 2);
  assert.equal(zonderTijd(a), zonderTijd(b));
  const md = tabel(a, { per: 'pad' });
  assert.match(md, /\| 1 \| uit \| 1 \|/);
  assert.match(md, /gemist % \(95 %-int\.\)/);
  assert.equal(a.find((r) => r.pad === 6).v.uit.startTelt, false); // telefoon later aan: geen klokstart-meting
});

function segAfst(p, a, b) {
  const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * bx, p.y - a.y - t * by);
}
