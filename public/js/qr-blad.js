// Ronde 2 Taak 15 (K9): printbaar blad met de QR-codes van alle patrouilles van een hike. Alleen leiding.
// Ronde 3 Taak 1 (G1/G2/L1): elke A4 is een eigen blok (.qb-pagina); keuze 8, 12, 15 (standaard) of 20 per A4, per apparaat onthouden.
import { apiFetch, getToken } from './shared/api.js';
import { TEAM_NAME } from './shared/colors.js';
import { sorteerTeams } from './leiding/volgorde.js';

const $ = (id) => document.getElementById(id);
const status = (t) => { $('qb-status').textContent = t; };
const TEGELIJK = 6; // zoveel QR-codes tegelijk laden
const OPTIES = [8, 12, 15, 20];
const STANDAARD = 15;
const KEUZE_SLEUTEL = 'ht_qr_per_a4';

function leesKeuze() {
  try { const n = Number(localStorage.getItem(KEUZE_SLEUTEL)); return OPTIES.includes(n) ? n : STANDAARD; } catch { return STANDAARD; }
}
function bewaarKeuze(n) { try { localStorage.setItem(KEUZE_SLEUTEL, String(n)); } catch { /* privemodus */ } }

let perA4 = leesKeuze();
let vakken = [];
let klaarTekst = null; // statustekst na het laden; volgt een andere keuze
const aantalBladen = () => Math.ceil(vakken.length / perA4);
const bladenTekst = () => { const b = aantalBladen(); return `${b} ${b === 1 ? 'blad' : 'bladen'} A4 (${perA4} per blad)`; };

/** Verdeelt de vakken over vaste A4-blokken met elk `perA4` vakken (laatste blad minder). */
function bouwPaginas() {
  const blad = $('qb-blad');
  const paginas = [];
  for (let i = 0; i < vakken.length; i += perA4) {
    const pagina = document.createElement('div');
    pagina.className = 'qb-pagina';
    pagina.dataset.per = String(perA4);
    pagina.append(...vakken.slice(i, i + perA4));
    paginas.push(pagina);
  }
  blad.replaceChildren(...paginas);
}

const hikeId = Number(new URLSearchParams(location.search).get('hike'));
// Ronde 5 Taak 3 (I2, P1–P4): met ?soort=… toont het blad de start- en finishcode van de hike in plaats van de patrouillecodes.
const soortParam = new URLSearchParams(location.search).get('soort');
// Ronde 6 Taak 3 (Q3): met ?soort=post één blad per post.
const postBlad = soortParam === 'post';
const startFinish = soortParam != null && !postBlad;
const UITLEG = {
  start: { titel: 'Start', uitleg: 'Scan deze code bij de start. Dan start jullie klok.' },
  finish: { titel: 'Finish', uitleg: 'Scan deze code bij de finish. Dan stopt jullie klok.' },
  startfinish: { titel: 'Start en finish', uitleg: 'Scan deze code bij de start en nog een keer bij de finish.' },
};

async function laadSvg(pad, label, plek) {
  try {
    const r = await fetch(pad, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) throw new Error(`fout ${r.status}`);
    const svg = new DOMParser().parseFromString(await r.text(), 'image/svg+xml').documentElement;
    if (svg.nodeName !== 'svg') throw new Error('geen SVG');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    plek.replaceChildren(document.importNode(svg, true));
    return true;
  } catch (e) {
    plek.replaceChildren(Object.assign(document.createElement('p'), { className: 'qb-fout', textContent: `QR laden mislukt (${e.message})` }));
    return false;
  }
}

/** Welke codes er op het start/finish-blad komen. Bij wisselende code of "leiding scant" alleen de startcode. */
function startFinishCodes(qr = {}) {
  const viaLeiding = !!(qr.wisselCode?.aan || qr.leidingScant?.aan);
  if (viaLeiding) return { codes: ['start'], viaLeiding };
  return { codes: qr.codes === 'een' ? ['startfinish'] : ['start', 'finish'], viaLeiding };
}

async function toonStartFinish(d) {
  document.title = `Start en finish - ${d.hike.name}`;
  $('qb-titel').textContent = `Start en finish: ${d.hike.name}`;
  $('qb-per').closest('label').style.display = 'none';
  const { codes, viaLeiding } = startFinishCodes(d.hike.settings?.qr ?? {});
  const blad = Object.assign(document.createElement('div'), { className: 'qb-sf' });
  blad.dataset.aantal = String(codes.length);
  const taken = codes.map((soort) => {
    const qr = Object.assign(document.createElement('div'), { className: 'qb-sf__qr' });
    const vak = Object.assign(document.createElement('section'), { className: 'qb-sf__vak' });
    vak.append(Object.assign(document.createElement('h2'), { className: 'qb-sf__titel', textContent: UITLEG[soort].titel }), qr,
      Object.assign(document.createElement('p'), { className: 'qb-sf__uitleg', textContent: UITLEG[soort].uitleg }));
    blad.append(vak);
    return laadSvg(`/api/hikes/${hikeId}/qr/${soort}.svg`, `QR-code ${UITLEG[soort].titel}`, qr);
  });
  if (viaLeiding) blad.append(Object.assign(document.createElement('p'), { className: 'qb-sf__leiding', textContent: 'Finishen gaat via de leiding' }));
  $('qb-blad').replaceChildren(blad);
  status('QR-codes laden…');
  const ok = (await Promise.all(taken)).every(Boolean);
  status(ok ? 'Klaar om af te drukken.' : 'Niet alle codes zijn geladen. Laad de pagina opnieuw voordat je afdrukt.');
  $('qb-print').disabled = false;
}

async function toonPosten(d) {
  document.title = `Posten - ${d.hike.name}`;
  $('qb-titel').textContent = `Posten: ${d.hike.name}`;
  $('qb-per').closest('label').style.display = 'none';
  const posten = (d.checkpoints ?? []).filter((c) => c.post);
  if (!posten.length) { status('Deze hike heeft nog geen posten. Zet in beheer bij een checkpoint "Dit is een post" aan.'); return; }
  const taken = posten.map((c) => {
    const titel = c.postInstellingen?.naam ? `Post: ${c.postInstellingen.naam}` : `Post bij checkpoint ${c.seq + 1}`;
    const qr = Object.assign(document.createElement('div'), { className: 'qb-sf__qr' });
    const vak = Object.assign(document.createElement('section'), { className: 'qb-sf__vak' });
    vak.append(Object.assign(document.createElement('h2'), { className: 'qb-sf__titel', textContent: titel }), qr,
      Object.assign(document.createElement('p'), { className: 'qb-sf__uitleg', textContent: 'Scan deze code als jullie bij de post zijn.' }));
    const blad = Object.assign(document.createElement('div'), { className: 'qb-sf qb-post' });
    blad.dataset.aantal = '1';
    blad.append(vak);
    return { blad, taak: laadSvg(`/api/hikes/${hikeId}/qr/post/${c.id}.svg`, `QR-code ${titel}`, qr) };
  });
  $('qb-blad').replaceChildren(...taken.map((t) => t.blad));
  status('QR-codes laden…');
  const ok = (await Promise.all(taken.map((t) => t.taak))).every(Boolean);
  status(ok ? `${posten.length} ${posten.length === 1 ? 'post' : 'posten'} · één blad per post. Klaar om af te drukken.`
    : 'Niet alle codes zijn geladen. Laad de pagina opnieuw voordat je afdrukt.');
  $('qb-print').disabled = false;
}

async function laadQr(team, plek) {
  try {
    return await laadSvg(`/api/teams/${team.id}/qr.svg`, `QR-code voor ${team.name}`, plek);
  } catch { return false; }
}

async function start() {
  if (!getToken() || !Number.isInteger(hikeId) || hikeId < 1) { status('Open dit blad vanuit beheer (alleen voor leiding).'); return; }
  $('qb-terug').href = `/beheer.html?hike=${hikeId}`;
  let d;
  try { d = await apiFetch(`/api/hikes/${hikeId}`); } catch (e) {
    status(e.status === 401 || e.status === 403 ? 'Dit blad is alleen voor leiding. Log in als leiding.' : `Laden mislukt: ${e.message}`);
    return;
  }
  if (postBlad) { await toonPosten(d); return; }
  if (startFinish) { await toonStartFinish(d); return; }
  const wedstrijd = d.hike.settings?.wedstrijd === true;
  document.title = `QR-codes - ${d.hike.name}`;
  $('qb-titel').textContent = `QR-codes: ${d.hike.name}`;
  // Alle teams, ook niet-geclaimde: het blad wordt vóór de start geprint.
  const teams = sorteerTeams(d.teams, d.hike);
  if (!teams.length) { status('Deze hike heeft nog geen patrouilles.'); return; }
  const taken = teams.map((t) => {
    const qr = Object.assign(document.createElement('div'), { className: 'qb-qr' });
    const naam = wedstrijd ? t.name : `${t.name}${TEAM_NAME[t.color] && TEAM_NAME[t.color] !== t.name ? ` (${TEAM_NAME[t.color]})` : ''}`;
    const vak = document.createElement('section');
    vak.className = 'qb-vak';
    vak.append(Object.assign(document.createElement('div'), { className: wedstrijd ? 'qb-naam qb-naam--nummer' : 'qb-naam', textContent: naam }), qr,
      Object.assign(document.createElement('div'), { className: 'qb-code', textContent: t.code }));
    vakken.push(vak);
    return () => laadQr(t, qr);
  });
  bouwPaginas();
  let klaar = 0, fouten = 0, i = 0;
  const voortgang = () => status(`${klaar} van ${teams.length} QR-codes geladen · ${bladenTekst()}`);
  voortgang();
  await Promise.all(Array.from({ length: Math.min(TEGELIJK, taken.length) }, async () => {
    while (i < taken.length) { const taak = taken[i++]; if (!(await taak())) fouten++; klaar++; voortgang(); }
  }));
  klaarTekst = fouten ? () => `${fouten} QR-code${fouten === 1 ? '' : 's'} niet geladen. Laad de pagina opnieuw voordat je afdrukt.`
    : () => `${teams.length} patrouilles · ${bladenTekst()}. Klaar om af te drukken.`;
  status(klaarTekst());
  $('qb-print').disabled = false;
}

$('qb-per').value = String(perA4);
$('qb-per').addEventListener('change', (e) => {
  const n = Number(e.target.value);
  if (!OPTIES.includes(n)) return;
  perA4 = n;
  bewaarKeuze(n);
  if (vakken.length) bouwPaginas();
  if (klaarTekst) status(klaarTekst());
});
$('qb-print').addEventListener('click', () => window.print());
start();
