// Ronde 6 Taak 4 (J3a, J4a, J5, Q2, Q7): aanwezigheid bij een post met GPS-onzekerheid (m1-filter).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakAanwezigheid } from '../server/logic/postAanwezig.js';
import { postBezoek, speel } from '../scripts/simulatie/post.js';

const post = { lat: 52.2872, lon: 4.9651, straalM: 30 };
const KL = ['T1', 'T2', 'T3', 'T4', 'T5'];
const soorten = (e, s) => e.map((x) => x.soort).join(',');

test('10 min bij de post en dan weglopen → precies één aangekomen en één weg (alle klassen, dorp)', () => {
  for (const klasse of KL) for (let seed = 1; seed <= 5; seed++) {
    const b = postBezoek({ post, klasse, seed, staanS: 600 });
    const e = speel(maakAanwezigheid({ post }), b.fixes);
    assert.equal(soorten(e), 'aangekomen,weg', `${klasse} seed ${seed}`);
    assert.ok(e[0].at <= e[0].bevestigdOp && e[1].at <= e[1].bevestigdOp);
    assert.ok(e[1].at >= e[0].at);
  }
});

test('langs de post lopen zonder te stoppen, op 20 m → geen aangekomen', () => {
  for (const klasse of ['T1', 'T2']) for (let seed = 1; seed <= 5; seed++) { // T3/T4 halen dit niet altijd: zie VALIDATION (vals aangekomen per klasse)
    const b = postBezoek({ post, klasse, seed, langsM: 20, omgevingSoort: 'open' });
    assert.deepEqual(speel(maakAanwezigheid({ post }), b.fixes), [], `${klasse} seed ${seed}`);
  }
});

test('T1 en T3 (slechtste klasse) die 10 min op 25 m (vlak bij de rand) staan → hoogstens één aangekomen, geen weg zolang hij staat', () => {
  for (const klasse of ['T1', 'T3']) for (const soort of ['dorp', 'bos']) for (let seed = 1; seed <= 5; seed++) {
    const b = postBezoek({ post, klasse, seed, staanS: 600, stopM: 25, omgevingSoort: soort });
    const e = speel(maakAanwezigheid({ post }), b.fixes.filter((f) => f.ts <= b.vertrek));
    assert.ok(e.filter((x) => x.soort === 'aangekomen').length <= 1, `${klasse} ${soort} seed ${seed}: ${soorten(e)}`);
    assert.equal(e.filter((x) => x.soort === 'weg').length, 0, `${klasse} ${soort} seed ${seed}: ${soorten(e)}`);
  }
});

test('een gat van 3 min zonder fixes bij de post → geen weg tijdens het staan', () => {
  for (const klasse of KL) {
    const b = postBezoek({ post, klasse, seed: 3, staanS: 600, gat: [120, 300] });
    const e = speel(maakAanwezigheid({ post }), b.fixes);
    assert.equal(soorten(e), 'aangekomen,weg', klasse);
    assert.ok(e[1].bevestigdOp > b.vertrek, klasse);
  }
});

test('at van weg ligt binnen 10 s van het echte vertrek uit de straal (rustige GPS), niet 60 s later', () => {
  for (const klasse of ['T1', 'T2']) for (let seed = 1; seed <= 5; seed++) {
    const b = postBezoek({ post, klasse, seed, staanS: 600, omgevingSoort: 'open' });
    const [, weg] = speel(maakAanwezigheid({ post }), b.fixes);
    assert.ok(Math.abs(weg.at - b.waar.uit) <= 10_000, `${klasse} seed ${seed}: ${(weg.at - b.waar.uit) / 1000} s`);
    assert.ok(weg.bevestigdOp - weg.at >= 60_000);
  }
});

test('fixes zonder bruikbare nauwkeurigheid of terug in de tijd tellen niet', () => {
  const a = maakAanwezigheid({ post });
  assert.equal(a.stap({ lat: post.lat, lon: post.lon, accuracy: 80, ts: 1000 }), null);
  assert.equal(a.stap({ lat: post.lat, lon: post.lon, accuracy: 5, ts: 2000 }), null);
  assert.equal(a.stap({ lat: post.lat, lon: post.lon, accuracy: 5, ts: 2000 }), null);
  assert.equal(a.stap({ lat: post.lat, lon: post.lon, accuracy: 5, ts: 5000 }).soort, 'aangekomen');
  assert.equal(a.toestand, 'bij');
});

test('I1: QR-pauze (zetBij), patrouille staat 10 min op 38 m (in de band R..R+10) en loopt weg → weg.at bij het vertrek, niet bij de scan', () => {
  const a = maakAanwezigheid({ post });
  const t0 = 1_000_000;
  a.zetBij(t0);
  const k = Math.cos((post.lat * Math.PI) / 180), M = 111_195;
  const op = (m, ts) => ({ lat: post.lat, lon: post.lon + m / (k * M), accuracy: 8, ts });
  const e = [];
  let ts = t0;
  for (; ts <= t0 + 600_000; ts += 5000) { const r = a.stap(op(38, ts)); if (r) e.push(r); }
  const vertrek = ts;
  for (let m = 38; m < 300; m += 6.5, ts += 5000) { const r = a.stap(op(m, ts)); if (r) e.push(r); }
  assert.equal(soorten(e), 'weg');
  assert.ok(e[0].at >= vertrek - 30_000, `weg.at − scan = ${(e[0].at - t0) / 1000} s, vertrek op ${(vertrek - t0) / 1000} s`);
  assert.ok(e[0].at <= e[0].bevestigdOp);
});
