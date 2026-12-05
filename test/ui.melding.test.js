// DOM-loze test van de timer-/sluitlogica van meldingen (ronde 2, Taak 2, F6/F23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakMeldingTimer, meldingDuur, zetMeldingDuur, DUUR_KEUZES, DUUR_KEY } from '../public/js/shared/melding.js';

/** Nepklok: setTimeout/clearTimeout/now met handmatig doorspoelen. */
function nepKlok() {
  let t = 0, id = 0; const timers = new Map();
  return {
    now: () => t,
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: t + ms }); return id; },
    clearTimeout: (i) => { timers.delete(i); },
    tick(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); t = due[1].at; due[1].fn();
      }
      t = end;
    },
  };
}
const geheugen = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('melding sluit na 30 s', () => {
  const klok = nepKlok(); let dicht = 0;
  maakMeldingTimer({ duurMs: 30000, onAfloop: () => dicht++, klok });
  klok.tick(29999); assert.equal(dicht, 0);
  klok.tick(1); assert.equal(dicht, 1);
});

test('kruisje (stop) sluit direct en de timer loopt daarna niet meer af', () => {
  const klok = nepKlok(); let dicht = 0;
  const t = maakMeldingTimer({ duurMs: 30000, onAfloop: () => dicht++, klok });
  t.stop(); klok.tick(60000); assert.equal(dicht, 0);
});

test('timer pauzeert bij hover en focus en loopt daarna de resttijd af', () => {
  const klok = nepKlok(); let dicht = 0;
  const t = maakMeldingTimer({ duurMs: 30000, onAfloop: () => dicht++, klok });
  klok.tick(20000);
  t.pauzeer('hover'); klok.tick(100000); assert.equal(dicht, 0);
  t.pauzeer('focus'); t.hervat('hover'); klok.tick(100000); assert.equal(dicht, 0, 'focus houdt hem nog vast');
  t.hervat('focus'); klok.tick(9999); assert.equal(dicht, 0);
  klok.tick(1); assert.equal(dicht, 1);
});

test('duurMs null: sluit nooit automatisch', () => {
  const klok = nepKlok(); let dicht = 0;
  const t = maakMeldingTimer({ duurMs: null, onAfloop: () => dicht++, klok });
  t.pauzeer('hover'); t.hervat('hover'); klok.tick(10 * 60000); assert.equal(dicht, 0);
});

test('meldingDuur: standaard 30 s, opgeslagen keuze wordt gebruikt, "Niet automatisch" = null', () => {
  assert.equal(meldingDuur(geheugen()), 30000);
  assert.equal(meldingDuur(geheugen({ [DUUR_KEY]: 'onzin' })), 30000);
  const s = geheugen();
  zetMeldingDuur(120000, s); assert.equal(meldingDuur(s), 120000);
  zetMeldingDuur(null, s); assert.equal(meldingDuur(s), null);
  assert.equal(meldingDuur(null), 30000, 'zonder opslag');
  assert.deepEqual(DUUR_KEUZES.map((k) => k.ms), [10000, 30000, 60000, 120000, 300000, null]);
});

import { maakStapel, maakHerhaalFilter, MAX_ZICHTBAAR } from '../public/js/shared/melding.js';

test('stapel: max. 3 zichtbaar, oudste eerst weg; gelijke melding vervangt de vorige', () => {
  assert.equal(MAX_ZICHTBAAR, 3);
  const s = maakStapel();
  const a = { sleutel: 'a' }, b = { sleutel: 'b' }, c = { sleutel: 'c' }, d = { sleutel: 'd' };
  assert.deepEqual(s.voegToe(a), []); s.voegToe(b); s.voegToe(c);
  assert.deepEqual(s.voegToe(d), [a]);
  assert.equal(s.aantal, 3);
  const b2 = { sleutel: 'b' };
  assert.deepEqual(s.voegToe(b2), [b]);
  assert.equal(s.aantal, 3);
  s.verwijder(b2); assert.equal(s.aantal, 2);
});

test('herhaalfilter: zelfde tekst niet opnieuw (ook na sluiten), wel na wissen of andere tekst', () => {
  const h = maakHerhaalFilter();
  assert.equal(h.moetTonen('fatal', 'Geen verbinding met de server'), true);
  assert.equal(h.moetTonen('fatal', 'Geen verbinding met de server'), false, 'sync-tik 10 s later');
  assert.equal(h.moetTonen('fatal', 'Deze hike is niet actief'), true);
  assert.equal(h.moetTonen('fatal', ''), false);
  assert.equal(h.moetTonen('fatal', 'Deze hike is niet actief'), true, 'na herstel weer tonen');
  h.vergeet('fatal');
  assert.equal(h.moetTonen('fatal', 'Deze hike is niet actief'), true);
});
