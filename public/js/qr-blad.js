// Ronde 2 Taak 15 (K9): printbaar blad met de QR-codes van alle patrouilles van een hike (8 per A4). Alleen leiding.
import { apiFetch, getToken } from './shared/api.js';
import { TEAM_NAME } from './shared/colors.js';
import { sorteerTeams } from './leiding/volgorde.js';

const $ = (id) => document.getElementById(id);
const status = (t) => { $('qb-status').textContent = t; };
const TEGELIJK = 6; // zoveel QR-codes tegelijk laden

const hikeId = Number(new URLSearchParams(location.search).get('hike'));

async function laadQr(team, plek) {
  try {
    const r = await fetch(`/api/teams/${team.id}/qr.svg`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) throw new Error(`fout ${r.status}`);
    const doc = new DOMParser().parseFromString(await r.text(), 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg.nodeName !== 'svg') throw new Error('geen SVG');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `QR-code voor ${team.name}`);
    plek.replaceChildren(document.importNode(svg, true));
    return true;
  } catch (e) {
    plek.replaceChildren(Object.assign(document.createElement('p'), { className: 'qb-fout', textContent: `QR laden mislukt (${e.message})` }));
    return false;
  }
}

async function start() {
  if (!getToken() || !Number.isInteger(hikeId) || hikeId < 1) { status('Open dit blad vanuit beheer (alleen voor leiding).'); return; }
  $('qb-terug').href = `/beheer.html?hike=${hikeId}`;
  let d;
  try { d = await apiFetch(`/api/hikes/${hikeId}`); } catch (e) {
    status(e.status === 401 || e.status === 403 ? 'Dit blad is alleen voor leiding. Log in als leiding.' : `Laden mislukt: ${e.message}`);
    return;
  }
  const wedstrijd = d.hike.settings?.wedstrijd === true;
  document.title = `QR-codes - ${d.hike.name}`;
  $('qb-titel').textContent = `QR-codes: ${d.hike.name}`;
  // Alle teams, ook niet-geclaimde: het blad wordt vóór de start geprint.
  const teams = sorteerTeams(d.teams, d.hike);
  if (!teams.length) { status('Deze hike heeft nog geen patrouilles.'); return; }
  const blad = $('qb-blad');
  const taken = teams.map((t) => {
    const qr = Object.assign(document.createElement('div'), { className: 'qb-qr' });
    const naam = wedstrijd ? t.name : `${t.name}${TEAM_NAME[t.color] && TEAM_NAME[t.color] !== t.name ? ` (${TEAM_NAME[t.color]})` : ''}`;
    const vak = document.createElement('section');
    vak.className = 'qb-vak';
    vak.append(Object.assign(document.createElement('div'), { className: 'qb-naam', textContent: naam }), qr,
      Object.assign(document.createElement('div'), { className: 'qb-code', textContent: t.code }));
    blad.append(vak);
    return () => laadQr(t, qr);
  });
  let klaar = 0, fouten = 0, i = 0;
  const bladen = Math.ceil(teams.length / 8);
  const voortgang = () => status(`${klaar} van ${teams.length} QR-codes geladen · ${bladen} ${bladen === 1 ? 'blad' : 'bladen'} A4`);
  voortgang();
  await Promise.all(Array.from({ length: Math.min(TEGELIJK, taken.length) }, async () => {
    while (i < taken.length) { const taak = taken[i++]; if (!(await taak())) fouten++; klaar++; voortgang(); }
  }));
  if (fouten) status(`${fouten} QR-code${fouten === 1 ? '' : 's'} niet geladen. Laad de pagina opnieuw voordat je afdrukt.`);
  else status(`${teams.length} patrouilles · ${bladen} ${bladen === 1 ? 'blad' : 'bladen'} A4. Klaar om af te drukken.`);
  $('qb-print').disabled = false;
}

$('qb-print').addEventListener('click', () => window.print());
start();
