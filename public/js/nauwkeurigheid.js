// Ronde 4 Taak 5 (H5, M3, M6): nauwkeurigheidskaart voor leiding. Alleen anonieme, samengevoegde vakken uit
// GET /api/nauwkeurigheid/kaart; kleur per vak = de band waarin de mediaan valt (gemeld of gemeten).
/* global L */
import { apiFetch, getToken } from './shared/api.js';
import { decorate } from './shared/ui.js';
import { maakMenu } from './shared/menu.js';
import { infoKnop } from './shared/info.js';
import { toonMelding } from './shared/melding.js';
import { BAND_LABELS, mediaanBand, vakTekst } from './shared/mediaanBand.js';

maakMenu(document.querySelector('.bh-balk'), { actief: 'nauwkeurigheid' });
for (const plek of document.querySelectorAll('[data-info]')) {
  plek.replaceWith(infoKnop(plek.dataset.titel ?? '', plek.dataset.info));
}
decorate();

const $ = (id) => document.getElementById(id);
const KLEUR_VAR = ['--goed', '--mos', '--let-op', '--team-oranje', '--fout'];
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const M_PER_GRAAD = 111_320;

function toLogin(msg = 'Log in als leiding.') {
  try { sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.href = '/';
}

let soort = 'gemeld';
let data = null;
let map = null;
let laag = null;
let gekozen = null;

const LEGENDA_TEKST = ['5 m of beter', ...BAND_LABELS.slice(1, -1), 'meer dan 50 m (onnauwkeurig)'];

function legendaRegel(klasse, tekst) {
  const li = document.createElement('li');
  const blok = document.createElement('span'); blok.className = `nk-blok ${klasse}`; blok.setAttribute('aria-hidden', 'true');
  li.append(blok, tekst);
  return li;
}

function legenda() {
  $('nk-legenda').replaceChildren(...LEGENDA_TEKST.map((t, i) => legendaRegel(`nk-b${i}`, t)),
    legendaRegel('nk-stil', 'Nog niet gemeten langs de weg'));
}

function maakKaart() {
  map = L.map('nk-kaart', { zoomControl: true });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'osm-laag', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  const pdok = L.tileLayer('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 19, attribution: 'Luchtfoto &copy; <a href="https://www.pdok.nl">PDOK</a>' });
  L.control.layers({ 'Kaart (OSM)': osm, 'Luchtfoto (PDOK)': pdok }).addTo(map);
  laag = L.layerGroup().addTo(map);
  map.setView([52.2, 5.3], 7);
}

function teken() {
  laag.clearLayers();
  const vakken = data?.vakken ?? [];
  const halfLat = (data?.celM ?? 50) / 2 / M_PER_GRAAD;
  const kleuren = KLEUR_VAR.map(css);
  const rand = css('--inkt');
  for (const vak of vakken) {
    const band = mediaanBand(vak[soort]);
    const halfLon = halfLat / Math.cos((52.2 * Math.PI) / 180);
    const r = L.rectangle([[vak.lat - halfLat, vak.lon - halfLon], [vak.lat + halfLat, vak.lon + halfLon]], {
      color: rand, weight: 1, opacity: 0.5,
      fillColor: band == null ? css('--lijn-sterk') : kleuren[band], fillOpacity: band == null ? 0.25 : 0.6,
    });
    r.on('click', () => { gekozen = vak; toonGekozen(); });
    r.addTo(laag);
  }
  toonGekozen();
}

function toonGekozen() {
  $('nk-gekozen').textContent = gekozen ? vakTekst(gekozen, soort) : 'Tik op een vak voor meer uitleg.';
}

function kiesSoort(nieuw) {
  soort = nieuw;
  for (const b of document.querySelectorAll('[data-soort]')) b.setAttribute('aria-selected', String(b.dataset.soort === soort));
  if (map) teken();
}

async function laad() {
  try { data = await apiFetch('/api/nauwkeurigheid/kaart'); } catch (e) {
    if (e.status === 401) return toLogin('Je sessie is verlopen. Log opnieuw in.');
    if (e.status === 403) return toLogin('Log in als leiding.');
    $('nk-hikes').textContent = 'Kon de kaart niet laden.';
    toonMelding({ tekst: e.status ? e.message : 'Geen verbinding met de server', soort: 'fout' });
    return;
  }
  const h = data.hikes ?? 0;
  $('nk-hikes').textContent = `De kaart bestaat uit ${h} ${h === 1 ? 'afgeronde hike' : 'afgeronde hikes'}.`;
  $('nk-leeg').hidden = data.vakken.length > 0;
  teken();
  if (data.vakken.length) {
    map.fitBounds(L.latLngBounds(data.vakken.map((v) => [v.lat, v.lon])).pad(0.1), { maxZoom: 17 });
  }
}

for (const b of document.querySelectorAll('[data-soort]')) b.addEventListener('click', () => kiesSoort(b.dataset.soort));
legenda();

if (!getToken()) toLogin();
else { maakKaart(); laad(); }
