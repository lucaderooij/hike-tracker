// Ronde 5 Taak 8: pure helpers van de sectie "Voorstellen" op de hikepagina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groepeerPerPatrouille, telOpen, bulkAantal, wachtTekst, teamsOpen, zonderTekst, infoTekst, drempelVan, DREMPELS } from '../public/js/hike/voorstellen.js';
import { describeAction } from '../public/js/hike/logTekst.js';

const v = (id, seq, status = 'open', kans = 0.5) => ({ id, seq, at: 1, kans, afstandM: 5, locaties: 2, status, uitleg: 'x' });
const lijst = { run: { status: 'klaar' }, teams: [
  { teamId: 2, voorstellen: [v(3, 4), v(4, 1, 'akkoord', 0.95)], zonder: [{ seq: 6, reden: 'ver_weg', dichtstbijM: 120 }, { seq: 2, reden: 'geen_gegevens', dichtstbijM: null }] },
  { teamId: 1, voorstellen: [v(1, 0, 'open', 0.9), v(2, 3, 'open', 0.89)], zonder: [] },
  { teamId: 3, voorstellen: [], zonder: [] },
] };
const teams = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }];

test('groepering per patrouille in teamvolgorde, gesorteerd op checkpointnummer; lege patrouilles weg', () => {
  const g = groepeerPerPatrouille(lijst, teams);
  assert.deepEqual(g.map((x) => x.team.name), ['A', 'B']);
  assert.deepEqual(g[1].voorstellen.map((x) => x.seq), [1, 4]);
  assert.deepEqual(g[1].zonder.map((x) => x.seq), [2, 6]);
  assert.equal(g[1].open, 1);
});

test('tellers: open, bulk (kans ≥ 0,9, alleen open), teams met open voorstellen', () => {
  assert.equal(telOpen(lijst), 3);
  assert.equal(bulkAantal(lijst), 1);
  assert.deepEqual([...teamsOpen(lijst)].sort(), [1, 2]);
  assert.equal(telOpen(null), 0);
});

test('wachtTekst: banner per runstatus', () => {
  assert.equal(wachtTekst({ run: { status: 'bezig' }, teams: [] }), 'Voorstellen worden berekend …');
  assert.equal(wachtTekst(lijst), 'Uitslag voorlopig: 3 voorstellen wachten op controle.');
  assert.equal(wachtTekst({ run: { status: 'klaar' }, teams: [{ teamId: 1, voorstellen: [v(1, 0)], zonder: [] }] }), 'Uitslag voorlopig: 1 voorstel wacht op controle.');
  assert.equal(wachtTekst({ run: { status: 'klaar' }, teams: [] }), null);
  assert.equal(wachtTekst({ run: { status: 'overgeslagen' }, teams: [] }), null);
  assert.equal(wachtTekst({ run: { status: 'fout' }, teams: [] }), null);
});

test('infoTekst: overgeslagen zegt dat er niet is gerekend (eindreview M-3)', () => {
  assert.equal(infoTekst({ run: { status: 'overgeslagen' }, teams: [] }), 'Voor deze hike zijn geen voorstellen berekend (afgerond vóór deze functie).');
  assert.equal(infoTekst({ run: { status: 'klaar' }, teams: [] }), 'Geen voorstellen voor deze hike.');
  assert.equal(infoTekst({ run: { status: 'bezig' }, teams: [] }), 'Voorstellen worden berekend …');
  assert.match(infoTekst(lijst), /^Controleer per patrouille/);
});

test('zonderTekst', () => {
  assert.equal(zonderTekst({ reden: 'geen_gegevens' }), 'geen gegevens');
  assert.equal(zonderTekst({ reden: 'ver_weg', dichtstbijM: 123.4 }), 'ver weg (± 123 m)');
  assert.equal(zonderTekst({ reden: 'ver_weg', dichtstbijM: null }), 'ver weg');
});

test('log: "via voorstel goedgekeurd door Naam"', () => {
  const e = (besluit) => ({ action: 'voorstel.besluit', actor: 'Anna', detail: { teamId: 1, seq: 2, besluit } });
  assert.equal(describeAction(e('akkoord'), () => 'Rood'), 'Checkpoint 3 voor Rood via voorstel goedgekeurd door Anna');
  assert.equal(describeAction(e('geweigerd'), () => 'Rood'), 'Voorstel checkpoint 3 voor Rood geweigerd door Anna');
  assert.equal(describeAction(e('open'), () => 'Rood'), 'Voorstel checkpoint 3 voor Rood teruggedraaid door Anna');
  assert.equal(describeAction({ action: 'voorstel.alles', actor: 'Anna', detail: { aantal: 4 } }, () => null),
    '4 checkpoints via voorstel goedgekeurd door Anna (alles met kans ≥ 90 %)');
});

test('bulkAantal met drempel (ronde 6 Taak 2): standaard 90, anders kans ≥ drempel / 100', () => {
  assert.equal(bulkAantal(lijst, 90), 1);
  assert.equal(bulkAantal(lijst, 80), 2);
  assert.equal(bulkAantal(lijst, 50), 3);
  assert.equal(bulkAantal(lijst, 95), 0);
  assert.equal(drempelVan({ settings: { voorstelDrempel: 70 } }), 70);
  assert.equal(drempelVan({ settings: {} }), 90);
  assert.deepEqual(DREMPELS, [50, 70, 80, 90, 95, 99]);
});
