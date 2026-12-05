// Sorteren van meldingen (ronde 3 Taak 8, G10/L8) en het piep-ritme in de wedstrijdmodus (L7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KLEUR_VOLGORDE } from '../public/js/shared/colors.js';
import { groepeerMeldingen, VOLGORDE_KEY, meldingVolgorde, zetMeldingVolgorde, maakPiepRem } from '../public/js/shared/meldingVolgorde.js';

const WD = { settings: { wedstrijd: true } };
const GEWOON = { settings: {} };
const m = (id, teamId, teamName, createdAt, color = 'rood') => ({ id, teamId, teamName, createdAt, color });
const ids = (groepen) => groepen.map((g) => g.meldingen.map((a) => a.id));

test('lege lijst → geen groepen (beide volgordes)', () => {
  assert.deepEqual(groepeerMeldingen([], { volgorde: 'recent', hike: WD }), []);
  assert.deepEqual(groepeerMeldingen([], { volgorde: 'patrouille', hike: WD }), []);
});

test('meest recent: één groep zonder kop, nieuwste eerst; gelijke tijd → hoogste id eerst', () => {
  const g = groepeerMeldingen([m(1, 1, '2', 100), m(2, 2, '10', 300), m(3, 3, '100', 300), m(4, 1, '2', 200)], { volgorde: 'recent', hike: WD });
  assert.equal(g.length, 1); assert.equal(g[0].team, null);
  assert.deepEqual(ids(g), [[3, 2, 4, 1]]);
});

test('per patrouille: nummers 2 < 10 < 100, nieuwste bovenaan in de groep', () => {
  const lijst = [m(1, 30, '100', 50), m(2, 20, '10', 60), m(3, 10, '2', 10), m(4, 20, '10', 90), m(5, 10, '2', 10)];
  const g = groepeerMeldingen(lijst, { volgorde: 'patrouille', hike: WD });
  assert.deepEqual(g.map((x) => x.team.name), ['2', '10', '100']);
  assert.deepEqual(ids(g), [[5, 3], [4, 2], [1]]);
});

test('per patrouille in de gewone modus: vaste kleurvolgorde uit de teamlijst', () => {
  const teams = new Map([[1, { id: 1, name: 'Bevers', color: 'blauw' }], [2, { id: 2, name: 'Wolven', color: 'rood' }]]);
  const g = groepeerMeldingen([m(1, 1, 'Bevers', 5, 'blauw'), m(2, 2, 'Wolven', 6, 'rood')], { volgorde: 'patrouille', hike: GEWOON, teams });
  // rood komt in KLEUR_VOLGORDE vóór blauw?
  const eerst = KLEUR_VOLGORDE.indexOf('rood') < KLEUR_VOLGORDE.indexOf('blauw') ? 'Wolven' : 'Bevers';
  assert.equal(g[0].team.name, eerst);
});

test('voorkeur per apparaat: standaard recent, onthoudt patrouille, onbekende waarde → recent', () => {
  const s = new Map(); const st = { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => s.set(k, v) };
  assert.equal(meldingVolgorde(st), 'recent');
  zetMeldingVolgorde('patrouille', st); assert.equal(s.get(VOLGORDE_KEY), 'patrouille'); assert.equal(meldingVolgorde(st), 'patrouille');
  s.set(VOLGORDE_KEY, 'raar'); assert.equal(meldingVolgorde(st), 'recent');
});

test('piep-rem: hoogstens één piep per 30 s, ook bij 20 meldingen tegelijk', () => {
  let t = 1000; const mag = maakPiepRem(30000, () => t);
  const n = Array.from({ length: 20 }, () => mag()).filter(Boolean).length;
  assert.equal(n, 1);
  t += 29999; assert.equal(mag(), false);
  t += 1; assert.equal(mag(), true);
});
