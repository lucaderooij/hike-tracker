// Ronde 5 Taak 3 (I2–I4): pure helpers van de scanpagina (public/js/scan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leesScanUrl, uitkomstTekst, klokBronTekst, voorstelMinuten, beginStap, sessieUitToken, vraagLocatie } from '../public/js/scan.js';
import { voorstelMinuten as voorstelServer } from '../server/logic/qr.js';

const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const om = (u, m) => new Date(2026, 11, 7, u, m).getTime();

test('leesScanUrl: geldige links', () => {
  assert.deepEqual(leesScanUrl('?h=3&s=start&k=abcDEF_-123'), { h: 3, s: 'start', k: 'abcDEF_-123', t: null, team: null });
  assert.deepEqual(leesScanUrl('h=3&s=wissel&k=x&t=12345'), { h: 3, s: 'wissel', k: 'x', t: 12345, team: null });
  assert.deepEqual(leesScanUrl('?h=3&s=team&k=x&team=7'), { h: 3, s: 'team', k: 'x', t: null, team: 7 });
  assert.equal(leesScanUrl('?h=3&s=startfinish&k=x').s, 'startfinish');
});

test('leesScanUrl: ontbrekende of ongeldige gegevens → null', () => {
  for (const q of ['', '?h=3&k=x', '?h=3&s=onzin&k=x', '?h=0&s=start&k=x', '?h=a&s=start&k=x', '?s=start&k=x',
    '?h=3&s=start', '?h=3&s=start&k=', '?h=3&s=wissel&k=x', '?h=3&s=wissel&k=x&t=1.5', '?h=3&s=team&k=x', '?h=3&s=team&k=x&team=nee']) {
    assert.equal(leesScanUrl(q), null, q);
  }
});

test('uitkomstTekst: vaste tekst per resultaat', () => {
  assert.equal(uitkomstTekst('gestart', { at: om(10, 2) }), 'Gestart om 10:02');
  assert.equal(uitkomstTekst('gefinisht', { at: om(12, 47), totaalMs: (2 * 60 + 45) * 60_000 + 30_000 }), 'Gefinisht om 12:47. Jullie tijd: 2:45');
  assert.equal(uitkomstTekst('te_vroeg', { minuten: 40 }), 'De finish telt pas na 40 min.');
  assert.equal(uitkomstTekst('al_gestart', {}), 'De klok liep al.');
  assert.equal(uitkomstTekst('niet_gestart', {}), 'De klok is nog niet gestart. Scan eerst de startcode.');
  assert.equal(uitkomstTekst('al_gefinisht', {}), 'Jullie zijn al gefinisht.');
  assert.equal(uitkomstTekst('finish_via_leiding', {}), 'Deze code finisht niet. De leiding finisht jullie.');
  assert.equal(uitkomstTekst('iets_anders', {}), 'De scan is verwerkt.');
});

test('klokBronTekst: hoe de klok startte en stopte', () => {
  assert.equal(klokBronTekst('Gestart', om(10, 2), 'qr'), 'Gestart: 10:02 (QR-scan)');
  assert.equal(klokBronTekst('Gestart', om(10, 2), 'auto'), 'Gestart: 10:02 (GPS)');
  assert.equal(klokBronTekst('Gestopt', om(12, 5), 'Anna'), 'Gestopt: 12:05 (leiding: Anna)');
  assert.equal(klokBronTekst('Gestopt', om(12, 5), null), 'Gestopt: 12:05');
  assert.equal(klokBronTekst('Gestart', null, 'qr'), '');
});

test('voorstelMinuten in de browser is gelijk aan die van de server', () => {
  for (const m of [0, 1000, 4000, 4321, 12000, 25000]) assert.equal(voorstelMinuten(m), voorstelServer(m), String(m));
});

test('beheer: vaste teksten letterlijk, geen routecontrole', () => {
  const js = read('js/beheer.js'), html = read('beheer.html');
  const alles = js + html;
  assert.ok(alles.includes("Let op: met één code kan een patrouille door twee keer te scannen tegelijk starten en finishen. Zet 'minimale looptijd' aan. Een foto van de code kan ook later gebruikt worden; 'GPS-controle bij de scan' helpt daartegen."));
  assert.ok(alles.includes('Oude afgedrukte codes werken daarna niet meer.'));
  assert.ok(alles.includes('QR bij start en finish'));
  for (const f of ['beheer.html', 'js/beheer.js', 'scan.html', 'js/scan.js', 'qr-blad.html', 'js/qr-blad.js', 'js/leiding/panel.js', 'js/leiding/main.js', 'js/patrol.js']) {
    assert.doesNotMatch(read(f), /routecontrole|routeControle/i, f);
  }
});

test('patrouille, QR-blad en sw: vaste teksten en shell', () => {
  assert.ok((read('patrol.html') + read('js/patrol.js')).includes('Laat deze code scannen door de leiding bij de finish.'));
  assert.ok((read('patrol.html') + read('js/patrol.js')).includes('Mijn finish-code'));
  assert.ok(read('js/qr-blad.js').includes('Finishen gaat via de leiding'));
  assert.ok((read('leiding.html') + read('js/leiding/main.js')).includes('Finish-code tonen'));
  const sw = read('sw.js');
  assert.match(sw, /ht-shell-v70/);
  assert.ok(sw.includes("'/scan.html'") && sw.includes("'/js/scan.js'"));
});

test('/scan opent de scanpagina', async () => {
  const { createApp } = await import('../server/app.js');
  const { loadConfig } = await import('../server/config.js');
  const { httpServer, io } = createApp({ db: null, config: loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y' }) });
  await new Promise((r) => httpServer.listen(0, r));
  try {
    const res = await fetch(`http://localhost:${httpServer.address().port}/scan?h=1&s=start&k=abc`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /id="scan-app"/);
  } finally {
    io.close();
    await new Promise((r) => httpServer.close(() => r()));
  }
});

test('beginStap: leiding, team-code, oud teamtoken van een andere hike', () => {
  const link = { h: 3, s: 'start' }, team = { h: 3, s: 'team' };
  assert.equal(beginStap(link, null), 'scan'); // 401 → patrouillecode
  assert.equal(beginStap(link, { role: 'team', hikeId: 3 }), 'scan');
  assert.equal(beginStap(link, { role: 'team', hikeId: 2 }), 'login-team');
  assert.equal(beginStap(link, { role: 'leiding', hikeId: null }), 'scan');
  assert.equal(beginStap(team, { role: 'leiding' }), 'vraag');
  assert.equal(beginStap(team, null), 'login-leiding');
  assert.equal(beginStap(team, { role: 'team', hikeId: 3 }), 'scan');
});

test('sessieUitToken en vraagLocatie', () => {
  const tok = (o) => `${Buffer.from(JSON.stringify(o)).toString('base64url')}.sig`;
  assert.deepEqual(sessieUitToken(tok({ role: 'team', teamId: 1, hikeId: 4 })), { role: 'team', hikeId: 4 });
  assert.deepEqual(sessieUitToken(tok({ role: 'leiding', name: 'A' })), { role: 'leiding', hikeId: null });
  assert.equal(sessieUitToken(null), null);
  assert.equal(sessieUitToken('onzin'), null);
  assert.equal(vraagLocatie(null), true);
  assert.equal(vraagLocatie('1'), true);
  assert.equal(vraagLocatie('0'), false);
});
