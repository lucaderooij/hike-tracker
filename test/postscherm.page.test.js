// Ronde 6 Taak 7 (J12, J15, J16, Q4): pure helpers van het postscherm en de teksten in log en paneel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sorteerPatrouilles, knoppenVoor, postPauzeVerzoek, standTekst, logboekRegels, voegBezoekToe, patrouilleNaam, bedienTekst }
  from '../public/js/leiding/postscherm.js';
import { describeAction, postBezoekRegel, pauzeBijPostenTekst } from '../public/js/hike/logTekst.js';
import { postPauzeLabel, postPauzeAlertTekst, pauzeAanKnop } from '../public/js/leiding/panel.js';
import { normaliseerPost } from '../server/logic/post.js';

const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const om = (u, m) => new Date(2026, 11, 7, u, m).getTime();

test('postscherm sorteert patrouilles bij de post bovenaan, dan op afstand', () => {
  const lijst = [
    { id: 1, name: 'Vos', stand: 'geweest', afstandM: 40 },
    { id: 2, name: 'Uil', stand: 'nu_hier', afstandM: 90 },
    { id: 3, name: 'Das', stand: 'nog_niet', afstandM: null },
    { id: 4, name: 'Mol', stand: 'nog_niet', afstandM: 15 },
    { id: 5, name: 'Ree', stand: 'nu_hier', afstandM: 5 },
  ];
  assert.deepEqual(sorteerPatrouilles(lijst).map((p) => p.id), [5, 2, 4, 1, 3]);
});

test('"Pauze aan" en "Verder" roepen de postpauze aan (server zet reden leiding)', () => {
  assert.deepEqual(postPauzeVerzoek(7, 3, 'start'), { path: '/api/teams/7/post-pauze', body: { actie: 'start', checkpointId: 3 } });
  assert.deepEqual(postPauzeVerzoek(7, 3, 'einde'), { path: '/api/teams/7/post-pauze', body: { actie: 'einde', checkpointId: 3 } });
  // de server-route gebruikt voor leiding altijd reden 'leiding'
  assert.match(readFileSync(new URL('../server/routes/teams.js', import.meta.url), 'utf8'), /\{ reden: 'leiding' \}/);
  const js = read('js/leiding/postscherm.js');
  assert.ok(js.includes("'Pauze aan'") && js.includes("'Verder'"));
});

test('een knop is alleen te zien als de regel aan staat', () => {
  const loopt = { stand: 'nu_hier', pauze: false, klok: 'running' }, opPauze = { stand: 'nu_hier', pauze: true, klok: 'paused' };
  const aan = normaliseerPost({ pauze: true });
  assert.deepEqual(knoppenVoor(loopt, aan), { grijs: false, pauzeAan: true, verder: false, wasHier: false });
  assert.deepEqual(knoppenVoor(opPauze, aan), { grijs: false, pauzeAan: false, verder: true, wasHier: false });
  const geenLeiding = normaliseerPost({ pauze: true, start: { leiding: false }, einde: { leiding: false } });
  assert.deepEqual(knoppenVoor(loopt, geenLeiding), { grijs: false, pauzeAan: false, verder: false, wasHier: false });
  assert.deepEqual(knoppenVoor(opPauze, geenLeiding), { grijs: false, pauzeAan: false, verder: false, wasHier: false });
  assert.equal(knoppenVoor({ ...loopt, klok: 'not_started' }, aan).pauzeAan, false);
  // post zonder pauze: geen Pauze aan, wel "Was hier" (bezoek bevestigen)
  assert.deepEqual(knoppenVoor({ ...loopt, stand: 'nog_niet' }, normaliseerPost({})), { grijs: false, pauzeAan: false, verder: false, wasHier: true });
});

test('per patrouille precies één stand', () => {
  const t = (ts) => new Date(ts).toTimeString().slice(0, 5);
  assert.equal(standTekst({ stand: 'nu_hier' }), 'Nu hier');
  assert.equal(standTekst({ stand: 'geweest', tijd: om(14, 2) }, t), 'Geweest (14:02)');
  assert.equal(standTekst({ stand: 'nog_niet' }), 'Nog niet geweest');
});

test('log: pauze bij post met GPS, QR, leiding met naam en de reden van het einde', () => {
  const d = (action, reden, actor = 'post:3') => describeAction({ action, actor, detail: { teamId: 1, postNaam: 'Molen', reden } }, () => 'Patrouille Uil');
  assert.equal(d('post.pauze', 'gps', 'gps'), 'Patrouille Uil: Pauze bij post Molen (GPS)');
  assert.equal(d('post.pauze', 'qr'), 'Patrouille Uil: Pauze bij post Molen (QR)');
  assert.equal(d('post.pauze', 'leiding', 'Anna'), 'Patrouille Uil: Pauze bij post Molen (leiding: Anna)');
  assert.equal(d('post.einde', 'weg', 'gps'), 'Patrouille Uil: Pauze bij post Molen voorbij (weggelopen)');
  assert.equal(d('post.einde', 'max', 'max'), 'Patrouille Uil: Pauze bij post Molen voorbij (maximale tijd)');
  assert.equal(d('post.einde', 'leiding', 'Bert'), 'Patrouille Uil: Pauze bij post Molen voorbij (leiding: Bert)');
});

test('postlogboek: elke aan- en afmelding met tijd en reden, nieuwste bovenaan, live bijgewerkt', () => {
  const tijd = (ts) => new Date(ts).toTimeString().slice(0, 5);
  const data = { post: { id: 3 }, logboek: [
    { id: 2, teamId: 1, soort: 'af', reden: 'weg', at: om(14, 9), by: 'gps' },
    { id: 1, teamId: 1, soort: 'aan', reden: 'gps', at: om(14, 2), by: 'gps' }] };
  const naam = (id) => patrouilleNaam({ 1: 'Uil', 2: 'Patrouille Vos' }[id]);
  assert.deepEqual(logboekRegels(data.logboek, naam, tijd), ['14:09 Patrouille Uil afgemeld (weggelopen)', '14:02 Patrouille Uil aangemeld (GPS)']);
  assert.equal(voegBezoekToe(data, { id: 3, checkpointId: 3, teamId: 2, soort: 'aan', reden: 'leiding', at: om(14, 12), by: 'Anna' }), true);
  assert.equal(voegBezoekToe(data, { id: 3, checkpointId: 3, teamId: 2, soort: 'aan', reden: 'leiding', at: om(14, 12), by: 'Anna' }), false);
  assert.equal(voegBezoekToe(data, { id: 4, checkpointId: 9, teamId: 2, soort: 'aan', reden: 'qr', at: om(14, 13) }), false);
  assert.equal(logboekRegels(data.logboek, naam, tijd)[0], '14:12 Patrouille Vos aangemeld (leiding: Anna)');
  assert.equal(postBezoekRegel({ soort: 'af', reden: 'klok', at: om(15, 0), by: 'klok' }, 'Patrouille Uil', tijd), '15:00 Patrouille Uil afgemeld (klok gestopt)');
  assert.equal(postBezoekRegel({ soort: 'aan', reden: 'qr', at: om(15, 0), by: null }, 'Patrouille Uil', tijd), '15:00 Patrouille Uil aangemeld (QR)');
  assert.equal(postBezoekRegel({ soort: 'aan', reden: 'qr', at: om(15, 0), by: null, opAfstandM: 400 }, 'Patrouille Uil', tijd), '15:00 Patrouille Uil aangemeld (QR, op afstand, ± 400 m)');
});

test('paneel: label "Pauze bij post …" en melding na 30 min', () => {
  assert.equal(postPauzeLabel({ postLabel: 'Molen', postNaam: 'Molen' }), 'Pauze bij post Molen');
  assert.equal(postPauzeLabel({ postLabel: '3', postNaam: 'Post 3' }), 'Pauze bij post 3');
  assert.equal(postPauzeLabel(null), '');
  assert.equal(postPauzeAlertTekst({ tekst: 'Patrouille Rood staat al 30 minuten op pauze bij post 2' }), 'Patrouille Rood staat al 30 minuten op pauze bij post 2');
  assert.equal(postPauzeAlertTekst({ teamName: 'Rood' }, { postLabel: 'Molen' }), 'Patrouille Rood staat al 30 minuten op pauze bij post Molen');
  const p = read('js/leiding/panel.js');
  assert.ok(p.includes("text: 'Verder'"));
});

test('leiding.html en sw: postscherm in de shell', () => {
  assert.ok(read('leiding.html').includes('id="postscherm"'));
  const sw = read('sw.js');
  assert.ok(sw.includes("'/js/leiding/postscherm.js'"));
  assert.match(sw, /ht-shell-v70/);
});

// Fixronde 1 (Q4, J12)
test('Q4: niet op de post → knoppen grijs met uitleg en afstand', () => {
  const p = { stand: 'nu_hier', pauze: false, klok: 'running' }, inst = normaliseerPost({ pauze: true, alleenOpLocatie: true });
  assert.equal(knoppenVoor(p, inst, { ok: false, afstandM: 340, oud: false }).grijs, true);
  assert.equal(knoppenVoor(p, inst, { ok: true, afstandM: 20, oud: false }).grijs, false);
  assert.equal(bedienTekst({ ok: false, afstandM: 340, oud: false }), 'Je bent niet bij deze post (± 340 m). Bedienen kan alleen op de post.');
  assert.equal(bedienTekst({ ok: false, afstandM: null, oud: true }), 'Je bent niet bij deze post (geen recente locatie). Bedienen kan alleen op de post.');
  assert.equal(bedienTekst({ ok: false, afstandM: 20, oud: true }), 'Je bent niet bij deze post (geen recente locatie). Bedienen kan alleen op de post.');
  assert.equal(bedienTekst({ ok: true }), '');
  // de fout van de server blijft staan tot de volgende actie: laad() wist hem niet
  const js = read('js/leiding/postscherm.js');
  assert.ok(/fout = ''; \/\/ de fout blijft staan tot de volgende actie/.test(js));
});

test('teamkaart: "Pauze aan bij post X" als de patrouille nu bij een post met pauze is', () => {
  const cps = [{ id: 4, postInstellingen: normaliseerPost({ pauze: true }) }, { id: 5, postInstellingen: normaliseerPost({}) }];
  const t = (o) => ({ clock: { status: 'running' }, postPauze: null, postHier: { checkpointId: 4, postLabel: 'Molen', pauze: false, bedienen: { ok: true, afstandM: 5, oud: false } }, ...o });
  assert.deepEqual(pauzeAanKnop(t({}), cps), { tekst: 'Pauze aan bij post Molen', grijs: false, uitleg: '' });
  assert.deepEqual(pauzeAanKnop(t({ postHier: { checkpointId: 4, postLabel: 'Molen', pauze: false, bedienen: { ok: false, afstandM: 340, oud: false } } }), cps),
    { tekst: 'Pauze aan bij post Molen', grijs: true, uitleg: 'Je bent niet bij deze post (± 340 m). Bedienen kan alleen op de post.' });
  assert.equal(pauzeAanKnop(t({ postHier: null }), cps), null);
  assert.equal(pauzeAanKnop(t({ postPauze: { checkpointId: 4 } }), cps), null);
  assert.equal(pauzeAanKnop(t({ clock: { status: 'paused' } }), cps), null);
  assert.equal(pauzeAanKnop(t({ postHier: { checkpointId: 5, postLabel: '2', pauze: false } }), cps), null); // post zonder pauze
  assert.equal(pauzeAanKnop(t({}), [{ id: 4, postInstellingen: normaliseerPost({ pauze: true, start: { leiding: false } }) }]), null);
});

test('uitslag en klassement: "Pauze bij posten: 7 min"', () => {
  assert.equal(pauzeBijPostenTekst(7 * 60_000 + 20_000), 'Pauze bij posten: 7 min');
  assert.equal(pauzeBijPostenTekst(0), '');
  assert.equal(pauzeBijPostenTekst(undefined), '');
  assert.ok(read('js/hike.js').includes('pauzeBijPostenTekst(t.postPauzeMs)'));
  assert.ok(read('js/leiding/panel.js').includes('pauzeBijPostenTekst(t.postPauzeMs)'));
});
