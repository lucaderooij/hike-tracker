// Ronde 2 Taak 5: vaste teamvolgorde en klassementsplaatsen (leidingscherm), plus pop-up zonder dubbele naam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sorteerTeams, plaatsen, KLEUR_VOLGORDE } from '../public/js/leiding/volgorde.js';

const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');

test('teams staan in kleurvolgorde, los van tijden of correcties', () => {
  const teams = [{ id: 4, color: 'groen' }, { id: 1, color: 'blauw' }, { id: 7, color: 'rood' }, { id: 2, color: 'geel' }];
  assert.deepEqual(sorteerTeams(teams).map((t) => t.color), ['rood', 'geel', 'blauw', 'groen']);
  assert.deepEqual(KLEUR_VOLGORDE.slice(0, 4), ['rood', 'geel', 'blauw', 'groen']);
});

test('wedstrijdmodus sorteert numeriek op nummer', () => {
  const teams = [{ id: 1, name: '12' }, { id: 2, name: '3' }, { id: 3, name: '101' }];
  assert.deepEqual(sorteerTeams(teams, { settings: { wedstrijd: true } }).map((t) => t.name), ['3', '12', '101']);
});

test('plaatsen: alleen gefinishte teams, gelijke tijd = gelijke plaats', () => {
  const teams = [
    { id: 1, status: 'finished', ms: 500 }, { id: 2, status: 'finished', ms: 300 },
    { id: 3, status: 'finished', ms: 500 }, { id: 4, status: 'finished', ms: 900 },
    { id: 5, status: 'running', ms: 100 },
  ];
  const p = plaatsen(teams, (t) => t.ms);
  assert.deepEqual([...p.entries()].sort((a, b) => a[0] - b[0]), [[1, 2], [2, 1], [3, 2], [4, 4]]);
  assert.equal(p.has(5), false);
});

test('correctie verandert de plaats, niet de volgorde', () => {
  const teams = [{ id: 1, color: 'rood', status: 'finished', ms: 900 }, { id: 2, color: 'geel', status: 'finished', ms: 600 }];
  assert.deepEqual(sorteerTeams(teams).map((t) => t.id), [1, 2]);
  assert.equal(plaatsen(teams, (t) => t.ms).get(1), 2);
  teams[0].ms -= 400; // bonustijd
  assert.deepEqual(sorteerTeams(teams).map((t) => t.id), [1, 2]);
  assert.equal(plaatsen(teams, (t) => t.ms).get(1), 1);
});

test('panel.js sorteert het klassement niet meer op tijd en gebruikt de vaste volgorde', () => {
  const js = read('js/leiding/panel.js');
  assert.match(js, /from '\.\/volgorde\.js'/);
  assert.doesNotMatch(js, /finalMs\(a, now\) - finalMs\(b, now\)/);
});

test('leiding-pop-up herhaalt de naam niet onder de kop', () => {
  const js = read('js/leiding/map.js');
  assert.match(js, /contactRow\(null, p\.phone, id\)/);
});

test('klassement houdt het actieve veld in beeld en ruimt formulieren van verwijderde teams op', () => {
  const js = read('js/leiding/panel.js');
  assert.match(js, /function scrollAnker\(\)/);
  assert.match(js, /forms\.delete\(id\)/);
  assert.doesNotMatch(js, /r\.pos\.setAttribute\('aria-label'/);
});

test('panel.js: rankingBox wordt pas na de declaratie direct gebruikt (geen TDZ bij createPanel)', () => {
  const js = read('js/leiding/panel.js');
  const decl = js.indexOf("const rankingBox = el(");
  assert.ok(decl > 0);
  // Directe aanroepen op functieniveau (2 spaties inspringing) vóór de declaratie breken createPanel.
  const vroeg = [...js.slice(0, decl).matchAll(/^ {2}rankingBox\./gm)];
  assert.deepEqual(vroeg.map((m) => m[0]), []);
});

// Ronde 2 Taak 12: gekochte power-ups per team; namen gelijk aan de server.
test('powerupRegel: lijst per team, leeg zonder aankopen; namen gelijk aan de server', async () => {
  const { powerupRegel, POWERUP_NAMEN } = await import('../public/js/leiding/panel.js');
  const { POWERUP_NAMEN: server } = await import('../server/logic/powerups.js');
  assert.deepEqual(POWERUP_NAMEN, { ...server });
  assert.equal(powerupRegel([]), '');
  assert.equal(powerupRegel([{ soort: 'opRoute', strafMin: 5, at: 0 }, { soort: 'terugNaarLaatste', naam: 'Breng mij terug', strafMin: 10, at: 1 }], () => '14:02'),
    'Power-ups: Zit ik goed? (+5 min, 14:02) · Breng mij terug (+10 min, 14:02)');
  assert.equal(powerupRegel([{ soort: 'opRoute', strafMin: 0, at: 0 }], () => '14:02'), 'Power-ups: Zit ik goed? (gratis, 14:02)');
});
