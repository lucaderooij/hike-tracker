import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wachtrijStand } from '../public/js/patrol/wachtrij.js';

const T0 = 1_000_000_000;
// Loopt elke seconde door een reeks invoer en geeft alle standen terug.
function loop(invoer) {
  let vorige = null; const uit = [];
  for (const [i, inv] of invoer.entries()) { vorige = wachtrijStand(inv(T0 + i * 1000), T0 + i * 1000, vorige); uit.push(vorige); }
  return uit;
}

test('online, wisselend 0 en 1, laatste verzending 3 s geleden: steeds Alles verstuurd', () => {
  const standen = loop(Array.from({ length: 30 }, (_, i) => (nu) => ({ queued: i % 2, online: true, lastSentAt: nu - 3000, tracking: true })));
  for (const s of standen) { assert.equal(s.tekst, 'Alles verstuurd'); assert.equal(s.toestand, 'goed'); }
});

test('online, 3 wachtend: na 10 s nog Alles verstuurd, na 15 s "3 locaties wachten"', () => {
  const standen = loop(Array.from({ length: 17 }, () => (nu) => ({ queued: 3, online: true, lastSentAt: nu - 2000, tracking: true })));
  assert.equal(standen[10].tekst, 'Alles verstuurd');
  assert.equal(standen[14].tekst, 'Alles verstuurd');
  assert.equal(standen[15].tekst, '3 locaties wachten');
  assert.equal(standen[15].toestand, 'let-op');
  assert.equal(standen[15].getal, true);
  assert.equal(standen[0].getal, false);
});

test('offline met 12: direct "12 locaties wachten op verbinding"', () => {
  const s0 = wachtrijStand({ queued: 1, online: true, lastSentAt: T0 - 1000, tracking: true }, T0, null);
  const s = wachtrijStand({ queued: 12, online: false, lastSentAt: T0 - 2000, tracking: true }, T0 + 1000, s0);
  assert.equal(s.tekst, '12 locaties wachten op verbinding');
  assert.equal(s.toestand, 'let-op');
  // en terug naar online ook direct
  const t = wachtrijStand({ queued: 0, online: true, lastSentAt: T0 + 1500, tracking: true }, T0 + 2000, s);
  assert.equal(t.tekst, 'Alles verstuurd');
});

test('iets wacht > 3 min tijdens tracking: fout', () => {
  let v = null;
  for (let t = 0; t <= 181000; t += 1000) v = wachtrijStand({ queued: 5, online: true, lastSentAt: T0 - 1000, tracking: true }, T0 + t, v);
  assert.equal(v.toestand, 'fout');
  assert.equal(v.tekst, '5 locaties wachten');
  let z = null;
  for (let t = 0; t <= 181000; t += 1000) z = wachtrijStand({ queued: 5, online: true, lastSentAt: T0 - 1000, tracking: false }, T0 + t, z);
  assert.notEqual(z.toestand, 'fout');
});

test('offline en > 3 min wachten: rood, tekst blijft "op verbinding"', () => {
  let v = null;
  for (let t = 0; t <= 600000; t += 1000) v = wachtrijStand({ queued: 12, online: false, lastSentAt: T0 - 1000, tracking: true }, T0 + t, v);
  assert.equal(v.tekst, '12 locaties wachten op verbinding');
  assert.equal(v.toestand, 'fout');
});

test('start met koude GPS: eerste fix (lastSentAt null) geeft geen rood of oranje', () => {
  let v = wachtrijStand({ queued: 0, online: true, lastSentAt: null, tracking: true }, T0, null);
  v = wachtrijStand({ queued: 1, online: true, lastSentAt: null, tracking: true }, T0 + 8000, v);
  assert.equal(v.tekst, 'Alles verstuurd'); assert.equal(v.toestand, 'goed');
  v = wachtrijStand({ queued: 0, online: true, lastSentAt: T0 + 8300, tracking: true }, T0 + 8300, v);
  assert.equal(v.toestand, 'goed');
  // ook met een bewaarde wachtrij bij hervatten (eerste aanroep, queued > 0)
  const h = wachtrijStand({ queued: 4, online: true, lastSentAt: null, tracking: true }, T0, null);
  assert.equal(h.toestand, 'goed');
});

test('na ≥ 30 s zonder fixes: één nieuwe fix geeft geen oranje', () => {
  let v = wachtrijStand({ queued: 0, online: true, lastSentAt: T0, tracking: true }, T0, null);
  v = wachtrijStand({ queued: 0, online: true, lastSentAt: T0, tracking: true }, T0 + 40000, v);
  v = wachtrijStand({ queued: 1, online: true, lastSentAt: T0, tracking: true }, T0 + 40000, v);
  assert.equal(v.tekst, 'Alles verstuurd');
});

test('klok teruggezet: oude stand vervalt', () => {
  const a = wachtrijStand({ queued: 0, online: true, lastSentAt: T0, tracking: true }, T0, null);
  const b = wachtrijStand({ queued: 1, online: false, lastSentAt: T0, tracking: true }, T0 - 60000, a);
  assert.equal(b.sinds, T0 - 60000);
});

test('tekst verandert hoogstens één keer per 5 s (online)', () => {
  // >2 wachtend, aantallen wisselen elke seconde
  const standen = loop(Array.from({ length: 60 }, (_, i) => (nu) => ({ queued: 3 + (i % 4), online: true, lastSentAt: nu - 1000, tracking: true })));
  let laatste = standen[0];
  for (let i = 1; i < standen.length; i++) {
    if (standen[i].tekst !== laatste.tekst) {
      assert.ok(standen[i].sinds - laatste.sinds >= 5000, `wissel na ${standen[i].sinds - laatste.sinds} ms`);
      laatste = standen[i];
    }
  }
});

test('enkelvoud', () => {
  assert.equal(wachtrijStand({ queued: 1, online: false, lastSentAt: T0, tracking: true }, T0, null).tekst, '1 locatie wacht op verbinding');
  let v = null;
  for (let t = 0; t <= 31000; t += 1000) v = wachtrijStand({ queued: 1, online: true, lastSentAt: T0 - 40000, tracking: true }, T0 + t, v);
  assert.equal(v.tekst, '1 locatie wacht');
});

test('online, ≤ 2 wachtend die ≥ 30 s wachten: aantal als let-op', () => {
  let v = null;
  for (let t = 0; t <= 31000; t += 1000) v = wachtrijStand({ queued: 2, online: true, lastSentAt: T0 - 1000, tracking: true }, T0 + t, v);
  assert.equal(v.tekst, '2 locaties wachten'); assert.equal(v.toestand, 'let-op');
});

test('trage maar werkende verbinding: wachtrij 1–2, nooit 0, verzendingen elke 3 s → blijft groen', () => {
  let v = null;
  for (let t = 0; t <= 300000; t += 1000) {
    v = wachtrijStand({ queued: 1 + ((t / 1000) % 2), online: true, lastSentAt: T0 + t - (t % 3000), tracking: true }, T0 + t, v);
    assert.equal(v.toestand, 'goed', `t=${t}`);
  }
});
