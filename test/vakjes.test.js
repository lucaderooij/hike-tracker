// Ronde 2 Taak 14 (F17, K10): checkpointVakjes — één gelijk vak per meedoend team, vaste volgorde, met de klok mee vanaf 12 uur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkpointVakjes, KLEUR_VOLGORDE } from '../public/js/shared/colors.js';
import { KLEUR_VOLGORDE as VOLGORDE_LEIDING } from '../public/js/leiding/volgorde.js';

const team = (id, color) => ({ id, color });
const kort = (v) => v.map((x) => [x.kleur, x.start, x.eind]);

test('volgorde K10 en gedeeld met het leidingscherm', () => {
  assert.deepEqual(KLEUR_VOLGORDE, ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars']);
  assert.equal(VOLGORDE_LEIDING, KLEUR_VOLGORDE);
});

test('0 teams → geen vakjes; 1 team → hele cirkel', () => {
  assert.deepEqual(checkpointVakjes([]), []);
  assert.deepEqual(checkpointVakjes(undefined), []);
  assert.deepEqual(kort(checkpointVakjes([team(7, 'paars')])), [['paars', 0, 360]]);
});

test('2 → helften, 3 → derden, 6 → zesden; volgorde op kleur, niet op invoer', () => {
  assert.deepEqual(kort(checkpointVakjes([team(2, 'blauw'), team(1, 'rood')])), [['rood', 0, 180], ['blauw', 180, 360]]);
  assert.deepEqual(kort(checkpointVakjes([team(3, 'oranje'), team(1, 'geel'), team(2, 'groen')])),
    [['geel', 0, 120], ['groen', 120, 240], ['oranje', 240, 360]]);
  const zes = checkpointVakjes([...KLEUR_VOLGORDE].reverse().map((c, i) => team(i + 1, c)));
  assert.deepEqual(zes.map((v) => v.kleur), KLEUR_VOLGORDE);
  zes.forEach((v, i) => { assert.equal(v.start, i * 60); assert.equal(v.eind, (i + 1) * 60); });
  assert.equal(zes[0].team.color, 'rood');
});

test('onbekende kleur (bv. geen) achteraan op id; invoer wordt niet aangepast', () => {
  const invoer = [team(9, 'geen'), team(4, 'geen'), team(5, 'rood')];
  const v = checkpointVakjes(invoer);
  assert.deepEqual(v.map((x) => x.team.id), [5, 4, 9]);
  assert.deepEqual(invoer.map((x) => x.id), [9, 4, 5]);
});

test('kleurvolgorde en maximum gelijk aan de server', async () => {
  const { TEAM_COLORS, MAX_TEAMS } = await import('../server/services/hikeService.js');
  const { MAX_PATROUILLES } = await import('../public/js/shared/colors.js');
  assert.deepEqual(TEAM_COLORS, KLEUR_VOLGORDE);
  assert.equal(MAX_TEAMS, MAX_PATROUILLES);
  // Ronde 2 Taak 15: maximum in de wedstrijdmodus.
  const server = await import('../server/services/hikeService.js');
  const client = await import('../public/js/shared/colors.js');
  assert.equal(server.MAX_WEDSTRIJD, client.MAX_WEDSTRIJD);
});
