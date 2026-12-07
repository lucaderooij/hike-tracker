import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauzeTekst, verwerkPostPauze, tijdHM, mss, klokVerschil } from '../public/js/patrol/postPauze.js';

const op = (h, m, s = 0) => new Date(2026, 11, 7, h, m, s).getTime();

test('pauzeTekst: aftelling en zonder maximale tijd', () => {
  const nu = op(14, 0);
  assert.equal(pauzeTekst({ postNaam: 'Molen', eindigtOm: nu + 299_000 }, nu), 'Pauze bij post Molen — nog 4:59');
  assert.equal(pauzeTekst({ postNaam: 'Molen', eindigtOm: null }, nu), 'Pauze bij post Molen — de klok staat stil');
  assert.equal(pauzeTekst({ postNaam: 'Molen', eindigtOm: nu - 5000 }, nu), 'Pauze bij post Molen — nog 0:00');
});

test('aftelling volgt de servertijd (klokverschil telefoon)', () => {
  const server = op(14, 0);
  const lokaal = server - 90_000; // telefoon loopt 1,5 min achter
  const d = klokVerschil(server, lokaal);
  const p = { postNaam: 'Molen', eindigtOm: server + 300_000 };
  assert.equal(pauzeTekst(p, lokaal + d), 'Pauze bij post Molen — nog 5:00');
  assert.equal(pauzeTekst(p, lokaal), 'Pauze bij post Molen — nog 6:30'); // zonder verschil fout
});

test('meldingen bij start, waarschuwing en einde', () => {
  const t = op(14, 0);
  assert.equal(verwerkPostPauze({ status: 'aan', postNaam: 'Molen', at: t, bevestigdOp: t }).melding.tekst, 'De klok staat stil: pauze bij post Molen.');
  assert.equal(verwerkPostPauze({ status: 'aan', postNaam: 'Molen', at: t, bevestigdOp: t }).melding.detail, undefined);
  assert.equal(verwerkPostPauze({ status: 'waarschuwing', postNaam: 'Molen', eindigtOm: t + 120_000, bevestigdOp: t }).melding.tekst,
    'Over 2 minuten loopt jullie tijd weer.');
  assert.equal(verwerkPostPauze({ status: 'uit', reden: 'max', postNaam: 'Molen', at: t, bevestigdOp: t }).melding.tekst, 'De klok loopt weer.');
});

test('teruggezet begin (GPS)', () => {
  const r = verwerkPostPauze({ status: 'aan', reden: 'gps', postNaam: 'Molen', at: op(14, 2), bevestigdOp: op(14, 3) });
  assert.equal(r.melding.detail, 'De pauze telt vanaf 14:02, toen jullie bij post Molen aankwamen.');
});

test('teruggezet einde: controleren, melding en +m:ss', () => {
  const tw = verwerkPostPauze({ status: 'vertrek_twijfel', postNaam: 'Molen', at: op(14, 9), bevestigdOp: op(14, 9, 10) });
  assert.equal(tw.twijfel, 'Vertrek bij post Molen gezien — we controleren het nog even.');
  assert.equal(tw.melding, null);
  const r = verwerkPostPauze({ status: 'uit', reden: 'weg', postNaam: 'Molen', at: op(14, 9), bevestigdOp: op(14, 10, 2) });
  assert.equal(r.melding.tekst, 'De klok loopt weer sinds 14:09, toen jullie bij post Molen vertrokken. De minuut sinds jullie vertrek telt mee.');
  assert.equal(r.plus, '+1:02 (vertrek 14:09)');
  assert.equal(r.twijfel, null);
  const r2 = verwerkPostPauze({ status: 'uit', reden: 'weg', postNaam: 'Molen', at: op(14, 9), bevestigdOp: op(14, 11, 0) });
  assert.match(r2.melding.tekst, /De 2 minuten sinds jullie vertrek telt mee\.$/);
});

test('vertrek vervalt: regel weg zonder melding', () => {
  const r = verwerkPostPauze({ status: 'vertrek_vervalt', postNaam: 'Molen' });
  assert.equal(r.melding, null);
  assert.equal(r.twijfel, null);
});

test('helpers', () => {
  assert.equal(tijdHM(op(9, 5)), '09:05');
  assert.equal(mss(62_000), '1:02');
});

test('fix: post zonder naam → "bij post 3" via postLabel', () => {
  const nu = op(14, 0);
  assert.equal(pauzeTekst({ postNaam: 'Post 3', postLabel: '3', eindigtOm: nu + 299_000 }, nu), 'Pauze bij post 3 — nog 4:59');
  assert.equal(verwerkPostPauze({ status: 'aan', postNaam: 'Post 3', postLabel: '3', at: nu, bevestigdOp: nu }).melding.tekst,
    'De klok staat stil: pauze bij post 3.');
});

test('fix: einde door gestopte klok → geen melding "De klok loopt weer."', () => {
  const r = verwerkPostPauze({ status: 'uit', reden: 'klok', postNaam: 'Molen', postLabel: 'Molen', at: op(14, 0), bevestigdOp: op(14, 0) });
  assert.equal(r.melding, null);
});

test('eindreview M-d: einde teruggezet om een andere reden (maximale tijd, leiding) → altijd uitleg met de tijd en de minuten', () => {
  const r = verwerkPostPauze({ status: 'uit', reden: 'max', postNaam: 'Molen', at: op(14, 9), bevestigdOp: op(14, 11, 0) });
  assert.equal(r.melding.tekst, 'De klok loopt weer sinds 14:09, toen de maximale pauzetijd bij post Molen voorbij was. De 2 minuten sinds 14:09 tellen mee.');
  assert.equal(r.plus, '+2:00 (sinds 14:09)');
  const l = verwerkPostPauze({ status: 'uit', reden: 'leiding', postNaam: 'Molen', at: op(14, 9), bevestigdOp: op(14, 9, 30) });
  assert.equal(l.melding.tekst, 'De klok loopt weer sinds 14:09, toen de pauze bij post Molen eindigde. De minuut sinds 14:09 telt mee.');
});
