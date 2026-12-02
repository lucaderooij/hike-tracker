import { apiFetch, getToken } from './shared/api.js';
import { TEAM_COLORS } from './shared/colors.js';

const $ = (id) => document.getElementById(id);
const STATUS = { concept: 'Concept', active: 'Actief', finished: 'Afgerond' };
const SOURCE = { 'osm-node': 'OSM-kruispunt', crossing: 'Kruising', roundabout: 'Rotonde', manual: 'Handmatig' };
const SETTINGS = ['radiusM', 'alertMinutes', 'lookahead', 'mergeM',
  'maxAccuracyM', 'matchToleranceM', 'maxSpeedMps', 'progressSlackM', 'progressWindowM'];

function toLogin(msg) {
  try { sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.href = '/';
}
if (!getToken()) toLogin('Log in als leiding.');

let msgTimer;
function say(text, isError = false) {
  const el = $('msg');
  el.textContent = text; el.hidden = !text; el.classList.toggle('error', isError);
  clearTimeout(msgTimer);
  if (text && !isError) msgTimer = setTimeout(() => { el.hidden = true; }, 4000);
}
/** API-aanroep; fouten tonen (Nederlandse servermelding) en null teruggeven. */
async function api(path, opts) {
  try { return await apiFetch(path, opts); } catch (e) {
    if (e.status === 401) toLogin('Je sessie is verlopen. Log opnieuw in.');
    else if (e.status === 403) toLogin('Alleen leiding heeft toegang tot beheer.');
    else say(e.status ? e.message : 'Geen verbinding met de server', true);
    if (e.status === 502) say(`${e.message} — De kruispunten kunnen niet automatisch berekend worden. `
      + 'Je kunt checkpoints handmatig plaatsen door op de kaart te klikken.', true);
    return null;
  }
}
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};
const today = () => new Date().toLocaleDateString('sv-SE');

const hikeId = Number(new URLSearchParams(location.search).get('hike')) || null;

/* ---------------- lijst ---------------- */
async function showList() {
  $('list-view').hidden = false; $('detail-view').hidden = true;
  const form = $('new-hike');
  form.date.value = today();
  const hikes = await api('/api/hikes');
  if (!hikes) return;
  const ul = $('hike-list'); ul.replaceChildren();
  if (!hikes.length) ul.append(el('li', { className: 'empty', textContent: 'Nog geen hikes.' }));
  for (const h of hikes) {
    const a = el('a', { href: `/beheer.html?hike=${h.id}`, textContent: h.name });
    ul.append(el('li', {}, a, ' ',
      el('span', { className: `status ${h.status}`, textContent: STATUS[h.status] ?? h.status }),
      el('span', { className: 'muted', textContent: ` ${h.date ?? 'geen datum'} · ${h.teamCount} teams` })));
    form.copyFrom.append(el('option', { value: h.id, textContent: `${h.name} (${h.date ?? '-'})` }));
  }
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = { name: form.name.value, date: form.date.value };
    if (form.copyFrom.value) body.copyFrom = Number(form.copyFrom.value);
    const r = await api('/api/hikes', { method: 'POST', body });
    if (r) location.href = `/beheer.html?hike=${r.id}`;
  });
}

/* ---------------- detail ---------------- */
let state = null; // {hike, checkpoints, teams}
let map, routeLine, cpLayer;

async function reload() {
  const d = await api(`/api/hikes/${hikeId}`);
  if (!d) return false;
  state = d;
  render();
  return true;
}

function render() {
  const { hike, teams } = state;
  const st = hike.status;
  document.title = `Beheer - ${hike.name}`;
  $('d-title').textContent = hike.name;
  const badge = $('d-status'); badge.textContent = STATUS[st]; badge.className = `status ${st}`;
  const meta = $('meta-form');
  if (document.activeElement?.form !== meta) { meta.name.value = hike.name; meta.date.value = hike.date ?? ''; }
  const finished = st === 'finished';
  for (const i of meta.elements) i.disabled = finished;
  $('btn-activate').hidden = st !== 'concept';
  $('btn-finish').hidden = st !== 'active';
  $('btn-reopen').hidden = st !== 'finished';
  $('btn-delete').hidden = st === 'active';
  $('status-help').textContent = {
    concept: 'Concept: route, checkpoints en teams kunnen nog worden aangepast. Activeren kan zodra er een route en minstens één team is.',
    active: 'Actief: de hike loopt. Route en checkpoints liggen vast. Volg de patrouilles op de live kaart.',
    finished: 'Afgerond: alleen-lezen. Heropenen maakt de hike weer actief.',
  }[st];

  // route
  $('route-tools').hidden = st !== 'concept';
  $('editor-help').textContent = st === 'concept'
    ? (hike.route ? 'Klik op de kaart om een checkpoint toe te voegen (wordt naar het dichtstbijzijnde kruispunt '
      + 'gesnapt), sleep een nummer om het te verplaatsen, klik erop om het te verwijderen.'
      : 'Upload eerst een GPX-bestand met de route.')
    : 'Checkpoints kunnen alleen in een concept-hike worden aangepast (alleen-lezen).';
  renderMap();

  // settings
  const sf = $('settings-form');
  for (const k of SETTINGS) if (sf[k] && document.activeElement !== sf[k]) sf[k].value = hike.settings?.[k] ?? '';
  for (const i of sf.elements) i.disabled = finished;

  // teams
  $('team-count').textContent = `${teams.length}/4`;
  const ul = $('team-list'); ul.replaceChildren();
  for (const t of teams) ul.append(teamItem(t, st));
  const used = new Set(teams.map((t) => t.color));
  const sel = $('team-form').color; sel.replaceChildren();
  for (const c of Object.keys(TEAM_COLORS)) if (!used.has(c)) sel.append(el('option', { value: c, textContent: c }));
  $('team-form').hidden = st !== 'concept' || teams.length >= 4;
}

const qrUrls = new Map();
async function loadQr(teamId, img, force = false) {
  if (!force && qrUrls.has(teamId)) { img.src = qrUrls.get(teamId); return; }
  try {
    const r = await fetch(`/api/teams/${teamId}/qr.svg`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    if (qrUrls.has(teamId)) URL.revokeObjectURL(qrUrls.get(teamId));
    qrUrls.set(teamId, url); img.src = url;
  } catch { /* offline */ }
}

function teamItem(t, st) {
  const swatch = el('span', { className: 'swatch' }); swatch.style.background = TEAM_COLORS[t.color];
  const name = el('input', { value: t.name, maxLength: 40, disabled: st === 'finished', ariaLabel: 'Teamnaam' });
  name.addEventListener('change', async () => {
    if (await api(`/api/teams/${t.id}`, { method: 'PATCH', body: { name: name.value } })) say('Teamnaam opgeslagen');
    await reload();
  });
  const img = el('img', { className: 'qr', alt: `QR-code voor ${t.name}` });
  loadQr(t.id, img);
  const code = el('code', { className: 'code', textContent: t.code });
  const actions = el('div', { className: 'actions' });
  if (st !== 'finished') {
    const nc = el('button', { type: 'button', textContent: 'Nieuwe code' });
    nc.addEventListener('click', async () => {
      if (!confirm(`Nieuwe code voor ${t.name}? De oude code en QR werken dan niet meer.`)) return;
      if (await api(`/api/teams/${t.id}/new-code`, { method: 'POST' })) { qrUrls.delete(t.id); await reload(); }
    });
    actions.append(nc);
  }
  if (st === 'concept') {
    const del = el('button', { type: 'button', className: 'danger', textContent: 'Verwijderen' });
    del.addEventListener('click', async () => {
      if (!confirm(`Team ${t.name} verwijderen?`)) return;
      if (await api(`/api/teams/${t.id}`, { method: 'DELETE' })) await reload();
    });
    actions.append(del);
  }
  return el('li', { className: 'team' }, img,
    el('div', { className: 'team-info' }, el('div', {}, swatch, ' ', el('span', { textContent: t.color })),
      name, el('div', {}, 'Code: ', code), actions));
}

function cpIcon(seq, editable) {
  return L.divIcon({ className: `cp-marker${editable ? ' editable' : ''}`, html: `<span>${Number(seq)}</span>`,
    iconSize: [26, 26], iconAnchor: [13, 13] });
}

function initMap() {
  map = L.map('map');
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers' });
  const pdok = L.tileLayer('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 19, attribution: 'Luchtfoto &copy; <a href="https://www.pdok.nl">PDOK</a>' });
  osm.addTo(map);
  L.control.layers({ 'Kaart (OSM)': osm, 'Luchtfoto (PDOK)': pdok }).addTo(map);
  map.setView([52.2, 4.98], 13);
  cpLayer = L.layerGroup().addTo(map);
  map.on('click', async (ev) => {
    if (state?.hike.status !== 'concept' || !state.hike.route) return;
    const r = await api(`/api/hikes/${hikeId}/checkpoints`, { method: 'POST',
      body: { lat: ev.latlng.lat, lon: ev.latlng.lng, snap: true } });
    if (r) { say('Checkpoint toegevoegd'); await reload(); }
  });
}

let fitted = false;
function renderMap() {
  if (!map) initMap();
  const { hike, checkpoints } = state;
  if (routeLine) routeLine.remove();
  routeLine = hike.route?.length ? L.polyline(hike.route, { color: '#7c3aed', weight: 4, opacity: 0.8 }).addTo(map) : null;
  if (routeLine && !fitted) { map.fitBounds(routeLine.getBounds(), { padding: [20, 20] }); fitted = true; }
  cpLayer.clearLayers();
  const editable = hike.status === 'concept';
  for (const cp of checkpoints) {
    const m = L.marker([cp.lat, cp.lon], { icon: cpIcon(cp.seq, editable), draggable: editable, title: `Checkpoint ${cp.seq}` });
    const box = el('div', { className: 'cp-popup' },
      el('strong', { textContent: `Checkpoint ${cp.seq}` }),
      el('div', { textContent: `Bron: ${SOURCE[cp.source] ?? cp.source ?? '-'}` }),
      cp.routeDistanceM != null ? el('div', { textContent: `Op ${(cp.routeDistanceM / 1000).toFixed(2)} km` }) : null);
    if (editable) {
      const del = el('button', { type: 'button', className: 'danger', textContent: 'Verwijderen' });
      del.addEventListener('click', async () => {
        if (await api(`/api/checkpoints/${cp.id}`, { method: 'DELETE' })) { say('Checkpoint verwijderd'); await reload(); }
      });
      box.append(del);
    }
    m.bindPopup(box);
    m.on('dragend', async () => {
      const p = m.getLatLng();
      if (await api(`/api/checkpoints/${cp.id}`, { method: 'PATCH', body: { lat: p.lat, lon: p.lng } })) say('Checkpoint verplaatst');
      await reload();
    });
    cpLayer.addLayer(m);
  }
  $('cp-count').textContent = `${checkpoints.length} checkpoints`;
}

async function loadAccuracy() {
  let src = state.hike, acc = await api(`/api/hikes/${hikeId}/accuracy`);
  let teams = state.teams;
  if (!acc?.teams.some((t) => t.n > 0)) {
    const prev = (await api('/api/hikes'))?.find((h) => h.status === 'finished' && h.id !== hikeId);
    if (prev) {
      const [a2, d2] = await Promise.all([api(`/api/hikes/${prev.id}/accuracy`), api(`/api/hikes/${prev.id}`)]);
      if (a2) { acc = a2; src = prev; teams = d2?.teams ?? []; }
    }
  }
  $('acc-caption').textContent = src.id === hikeId
    ? 'Gemeten GPS-nauwkeurigheid (deze hike)' : `Gemeten GPS-nauwkeurigheid (vorige hike: ${src.name})`;
  const body = $('acc-body'); body.replaceChildren();
  const rows = (acc?.teams ?? []).filter((t) => t.n > 0);
  if (!rows.length) body.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'Nog geen metingen beschikbaar.' })));
  const fmt = (v) => (v == null ? '-' : `${Math.round(v)} m`);
  for (const t of rows) {
    const team = teams.find((x) => x.id === t.teamId);
    body.append(el('tr', {}, el('td', { textContent: team?.name ?? `Team ${t.teamId}` }),
      el('td', { textContent: fmt(t.medianM) }), el('td', { textContent: fmt(t.p90M) }), el('td', { textContent: String(t.n) })));
  }
}

function wireDetail() {
  $('meta-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body: { name: f.name.value, date: f.date.value } })) {
      say('Opgeslagen'); f.name.blur(); f.date.blur(); await reload();
    }
  });
  const lifecycle = (id, action, confirmText, after) => $(id).addEventListener('click', async () => {
    if (confirmText && !confirm(confirmText())) return;
    const r = await api(`/api/hikes/${hikeId}${action}`, { method: action ? 'POST' : 'DELETE' });
    if (r) { if (after) after(); else { say('Gelukt'); await reload(); } }
  });
  lifecycle('btn-activate', '/activate');
  lifecycle('btn-finish', '/finish', () => `Hike "${state.hike.name}" afronden? Lopende klokken worden gestopt.`);
  lifecycle('btn-reopen', '/reopen');
  lifecycle('btn-delete', '', () => `Hike "${state.hike.name}" definitief verwijderen? Dit kan niet ongedaan worden.`,
    () => { location.href = '/beheer.html'; });

  $('gpx-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const text = await file.text();
    ev.target.value = '';
    try {
      const r = await fetch(`/api/hikes/${hikeId}/gpx`, { method: 'POST', body: text,
        headers: { 'Content-Type': 'application/gpx+xml', Authorization: `Bearer ${getToken()}` } });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return say(data.error ?? `Fout ${r.status}`, true);
      say(`Route geladen: ${data.points} punten, ${(data.lengthM / 1000).toFixed(1)} km. Bereken nu de kruispunten.`);
      fitted = false; await reload();
    } catch { say('Geen verbinding met de server', true); }
  });
  $('btn-compute').addEventListener('click', async (ev) => {
    if (state.checkpoints.length && !confirm('Bestaande checkpoints worden vervangen. Doorgaan?')) return;
    ev.target.disabled = true; say('Kruispunten berekenen…');
    const r = await api(`/api/hikes/${hikeId}/checkpoints/compute`, { method: 'POST' });
    ev.target.disabled = false;
    if (r) { say(`${r.count} kruispunten berekend`); await reload(); }
  });

  $('settings-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const settings = {};
    for (const k of SETTINGS) { const v = ev.target[k]?.value; if (v !== '' && v != null) settings[k] = Number(v); }
    if (await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body: { settings } })) { say('Instellingen opgeslagen'); await reload(); }
  });

  $('team-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (await api(`/api/hikes/${hikeId}/teams`, { method: 'POST', body: { name: f.name.value, color: f.color.value } })) {
      f.reset(); await reload();
    }
  });
}

if (hikeId) {
  $('list-view').hidden = true; $('detail-view').hidden = false;
  wireDetail();
  if (await reload()) loadAccuracy();
} else {
  showList();
}
