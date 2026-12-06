import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batterijLaag, vermoedEnergieModus, gpsTraag, meldingTeksten, letOpReden, telefoonOntvangen } from '../public/js/shared/telefoonCheck.js';

// Ronde 4 Taak 2 (H2, H12): pure functies van de telefooncheck.
test('batterijLaag: grens 20 %, nooit tijdens laden', () => {
  assert.equal(batterijLaag({ level: 0.20, charging: false }), true);
  assert.equal(batterijLaag({ level: 0.21, charging: false }), false);
  assert.equal(batterijLaag({ level: 0.05, charging: true }), false);
  assert.equal(batterijLaag({}), false);
  assert.equal(batterijLaag(null), false);
});

test('vermoedEnergieModus: alleen iPhone rond 30 beelden/s', () => {
  assert.equal(vermoedEnergieModus({ fps: 30, isIos: true }), true);
  assert.equal(vermoedEnergieModus({ fps: 60, isIos: true }), false);
  assert.equal(vermoedEnergieModus({ fps: 30, isIos: false }), false);
  assert.equal(vermoedEnergieModus({ fps: null, isIos: true }), false);
});

// Punten langs een meridiaan: 0,0001 graad breedte ≈ 11,1 m.
const pad = (n, stapS, stapGraad) => Array.from({ length: n }, (_, i) => ({ ts: i * stapS * 1000, lat: 52 + i * stapGraad, lon: 5 }));

test('gpsTraag: stilstaan met updates elke 40 s is niet traag', () => {
  assert.equal(gpsTraag(pad(5, 40, 0.000005), { zichtbaar: true }), false);
});
test('gpsTraag: 150 m lopen met updates elke 20 s is traag', () => {
  // 9 punten over 160 s, totaal ≈ 150 m
  assert.equal(gpsTraag(pad(9, 20, 0.000169), { zichtbaar: true }), true);
});
test('gpsTraag: snelle updates bij lopen zijn niet traag', () => {
  assert.equal(gpsTraag(pad(37, 5, 0.0000375), { zichtbaar: true }), false);
});
test('gpsTraag: pagina verborgen geeft nooit traag', () => {
  assert.equal(gpsTraag(pad(9, 20, 0.000169), { zichtbaar: false }), false);
});
test('gpsTraag: alleen de laatste 3 minuten tellen; te weinig punten is niet traag', () => {
  const oud = pad(9, 20, 0.000169).map((p) => ({ ...p, ts: p.ts - 600000 }));
  const nu = [{ ts: 0, lat: 52.1, lon: 5 }];
  assert.equal(gpsTraag([...oud, ...nu], { zichtbaar: true }), false);
  assert.equal(gpsTraag([], { zichtbaar: true }), false);
});

test('meldingTeksten: B1-teksten met percentage, leeg als de oorzaak weg is', () => {
  const t = meldingTeksten({ batterijLaag: true, batterijNiveau: 0.15, energieModus: true, gpsTraag: true });
  assert.equal(t.batterij, 'Je batterij is bijna leeg (15 %). De telefoon gebruikt de GPS dan minder vaak. Laad hem op of zet batterijbesparing uit.');
  assert.equal(t.energie, 'Batterijbesparing staat misschien aan. Dat kan de GPS minder nauwkeurig maken. Zet hem uit als dat kan.');
  assert.equal(t.traag, 'Je locatie komt traag binnen. Zet batterijbesparing uit en houd deze pagina open.');
  assert.deepEqual(meldingTeksten({}), { batterij: '', energie: '', traag: '' });
});

test('letOpReden: reden zolang de vlag geldig is, daarna leeg', () => {
  const tel = telefoonOntvangen({ batterijLaag: true, energieModus: false, gpsTraag: true, resterendMs: 300000 }, 1000);
  assert.equal(letOpReden(tel, 1000), 'batterij bijna leeg, locatie komt traag binnen');
  assert.equal(letOpReden(tel, 301001), '');
  assert.equal(letOpReden(null, 0), '');
  assert.equal(telefoonOntvangen(null, 0), null);
});

test('energieUitVensters: pas na twee vensters op rij rond 30 beelden/s, alleen iPhone', async () => {
  const { energieUitVensters } = await import('../public/js/shared/telefoonCheck.js');
  assert.equal(energieUitVensters([30], true), false);
  assert.equal(energieUitVensters([30, 31], true), true);
  assert.equal(energieUitVensters([60, 30], true), false);
  assert.equal(energieUitVensters([30, 60], true), false);
  assert.equal(energieUitVensters([30, 30], false), false);
  assert.equal(energieUitVensters([], true), false);
});

// Eindreview ronde 4: één uitschieter bij stilstaan mag geen "traag" geven; batterijtekst in stappen van 5 %.
test('gpsTraag: stilstaan met één verre uitschieter (iPhone, weinig updates) is niet traag', () => {
  const p = pad(6, 30, 0.000005);
  p[3] = { ...p[3], lat: 52.0015 }; // ± 165 m sprong, één punt
  assert.equal(gpsTraag(p, { zichtbaar: true }), false);
  const q = pad(6, 30, 0.000005).map((u) => ({ ...u, accuracy: 10 }));
  q[3] = { ...q[3], lat: 52.002, accuracy: 120 }; // onnauwkeurige fix telt niet mee
  assert.equal(gpsTraag(q, { zichtbaar: true }), false);
});
test('gpsTraag: echt traag lopen met nauwkeurigheid erbij blijft traag', () => {
  const p = pad(9, 20, 0.000169).map((u) => ({ ...u, accuracy: 8 }));
  assert.equal(gpsTraag(p, { zichtbaar: true }), true);
});
test('meldingTeksten: batterijpercentage afgerond op 5 % (geen nieuwe melding bij elke procent)', () => {
  const a = meldingTeksten({ batterijLaag: true, batterijNiveau: 0.19 }).batterij;
  const b = meldingTeksten({ batterijLaag: true, batterijNiveau: 0.18 }).batterij;
  assert.equal(a, b);
  assert.match(a, /\(20 %\)/);
  assert.match(meldingTeksten({ batterijLaag: true, batterijNiveau: 0.17 }).batterij, /\(15 %\)/);
});
