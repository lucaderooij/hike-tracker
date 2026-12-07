import { getToken } from './shared/api.js';
import { TEAM_COLORS, TEAM_LETTER, TEAM_NAME, MAX_PATROUILLES, MAX_WEDSTRIJD } from './shared/colors.js';
import { sorteerTeams } from './leiding/volgorde.js';
import { pastBijNummer, weergaveNaam } from './shared/stand.js';
import { decorate } from './shared/ui.js';
import { maakMenu } from './shared/menu.js';
import { toonMelding } from './shared/melding.js';
import { infoKnop } from './shared/info.js';
import { voorstelMinuten } from './scan.js';
import { icon } from './shared/icons.js';

maakMenu(document.querySelector('.bh-balk'), { actief: 'beheer' });
// Ronde 2 Taak 12: standaard straftijd per power-up (K7).
const PU_DEFAULTS = { opRoute: 5, welkKruispunt: 5, terugNaarLaatste: 10 };

// Toelichtingen achter een ⓘ naast de veldtitel (Taak 4 / F5): elk [data-info] wordt een infoKnop.
for (const plek of document.querySelectorAll('[data-info]')) {
  const titel = plek.dataset.titel || plek.parentElement.querySelector('.ht-veld__label')?.textContent || '';
  plek.replaceWith(infoKnop(titel, plek.dataset.info));
}

const $ = (id) => document.getElementById(id);
const STATUS = { concept: 'Concept', active: 'Actief', finished: 'Afgerond' };
const STATUS_CHIP = { concept: 'ht-chip--let-op', active: 'ht-chip--goed ht-chip--dot', finished: 'ht-chip--info' };
const chipClass = (st) => `ht-chip ${STATUS_CHIP[st] ?? 'ht-chip--rust'}`;
const SOURCE = { 'osm-node': 'OSM-kruispunt', crossing: 'Kruising', roundabout: 'Rotonde', manual: 'Handmatig' };
const DEFAULTS = { startRadiusM: 30, offRouteM: 50, offRouteMinutes: 3 };
const SETTINGS = ['radiusM', 'alertMinutes', 'lookahead', 'mergeM',
  'maxAccuracyM', 'matchToleranceM', 'maxSpeedMps', 'progressSlackM', 'progressWindowM', 'startRadiusM', 'offRouteM', 'offRouteMinutes'];

function toLogin(msg) {
  try { sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.href = '/';
  throw new Error('Niet ingelogd'); // stopt verdere uitvoering
}
if (!getToken()) toLogin('Log in als leiding.');

/** Melding met kruisje, sluit vanzelf (Taak 2, F6). */
function say(text, isError = false) {
  if (text) toonMelding({ tekst: text, soort: isError ? 'fout' : 'succes' });
}
/** API-aanroep; fouten tonen (Nederlandse servermelding) en null teruggeven. */
async function request(path, { method = 'GET', body, type } = {}) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body !== undefined) headers['Content-Type'] = type ?? 'application/json';
  const res = await fetch(path, { method, headers,
    body: body === undefined ? undefined : (type ? body : JSON.stringify(body)) });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* geen json */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || `Fout ${res.status}`), { status: res.status });
  return data ?? {};
}
/** onError(e) mag een eigen melding tonen en true teruggeven. */
async function api(path, opts = {}, onError) {
  try { return await request(path, opts); } catch (e) {
    if (e.status === 401) toLogin('Je sessie is verlopen. Log opnieuw in.');
    if (e.status === 403) toLogin('Alleen leiding heeft toegang tot beheer.');
    if (!onError?.(e)) say(e.status ? e.message : 'Geen verbinding met de server', true);
    return null;
  }
}
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};
// Eindreview: tekst van leiding nooit als HTML in een Leaflet-tooltip; een DOM-node met textContent.
const alsTekst = (t) => { const s = document.createElement('span'); s.textContent = String(t ?? ''); return s; };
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
  // Ronde 2 Taak 8: beheer toont alleen concept- en actieve hikes (nieuwste boven); afgeronde staan in het archief.
  // "Kopie van" biedt alle hikes aan, ook gearchiveerde.
  const nieuwsteEerst = (a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || b.id - a.id;
  hikes.sort(nieuwsteEerst);
  const lopend = hikes.filter((h) => h.status !== 'finished');
  if (!lopend.length) ul.append(el('li', { className: 'bh-leeg ht-muted', textContent: 'Geen hikes in voorbereiding. Maak hierboven een nieuwe hike aan.' }));
  for (const h of hikes) {
    form.copyFrom.append(el('option', { value: h.id, textContent: `${h.name} (${h.date ?? '-'})${h.status === 'finished' ? ' · archief' : ''}` }));
  }
  for (const h of lopend) {
    const a = el('a', { href: `/beheer.html?hike=${h.id}`, className: 'bh-hike' },
      el('span', { className: 'bh-hike__naam', textContent: h.name }),
      el('span', { className: 'bh-hike__meta ht-muted', textContent: `${h.date ?? 'geen datum'} · ${h.teamCount} teams` }),
      el('span', { className: chipClass(h.status), textContent: STATUS[h.status] ?? h.status }));
    ul.append(el('li', {}, a));
  }
  loadOsm();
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
// Eindreview I4: breedte van de inhoud = kaart − zoomknoppen (60) − rechts (12) − randen van de pop-up (± 50); hooguit 300 (Leaflet).
const popupBreedte = () => Math.max(160, Math.min(300, (map?.getSize().x ?? 400) - 122));
let reloadSeq = 0, dragging = false, pendingRender = false, computing = false;
const dirty = new Set(); // formulieren met onopgeslagen wijzigingen

async function reload() {
  const my = ++reloadSeq;
  const d = await api(`/api/hikes/${hikeId}`);
  if (!d || my !== reloadSeq) return !!d; // alleen de nieuwste reload rendert
  // Ronde 2 Taak 8: een afgeronde hike staat in het archief (alleen-lezen), niet in beheer.
  if (d.hike.status === 'finished') { location.replace(`/hike.html?id=${d.hike.id}`); return true; }
  state = d;
  if (dragging) pendingRender = true; else render();
  return true;
}

function render() {
  const { hike, teams } = state;
  const st = hike.status;
  document.title = `Beheer - ${hike.name}`;
  $('d-title').textContent = hike.name;
  const badge = $('d-status'); badge.textContent = STATUS[st]; badge.className = chipClass(st);
  const meta = $('meta-form');
  if (!dirty.has(meta)) { meta.name.value = hike.name; meta.date.value = hike.date ?? ''; }
  const finished = st === 'finished'; // komt niet meer voor (doorgestuurd naar het archief); voor de zekerheid alleen-lezen
  for (const i of meta.elements) i.disabled = finished;
  $('btn-activate').hidden = st !== 'concept';
  $('btn-finish').hidden = st !== 'active';
  $('btn-delete').hidden = st !== 'concept'; // gearchiveerde hikes verwijder je in het archief (K5)
  $('status-help').textContent = {
    concept: 'Concept: route, checkpoints en teams kunnen nog worden aangepast. Activeren kan zodra er een route en minstens één team is.',
    active: 'Actief: de hike loopt. Route en checkpoints liggen vast. Volg de patrouilles op de live kaart.',
    finished: 'Afgerond: deze hike staat in het archief.',
  }[st];

  // route
  $('route-tools').hidden = st !== 'concept';
  $('editor-help').textContent = st === 'concept'
    ? (hike.route ? 'Klik op de kaart (binnen 50 m van de route) om een checkpoint toe te voegen; het wordt naar het '
      + 'dichtstbijzijnde kruispunt gesnapt. Sleep een nummer om het te verplaatsen, klik erop voor details/verwijderen.'
      : 'Upload eerst een GPX-bestand met de route.')
    : 'Checkpoints kunnen alleen in een concept-hike worden aangepast (alleen-lezen).';
  renderMap();

  // settings
  const sf = $('settings-form');
  // Ronde 4 Taak 12: schakelaar (hele rij) alleen als de server HT_GPS_ADAPTIEF=1 heeft.
  $('rij-gpsAdaptief').style.display = state.functies?.gpsAdaptief === true ? '' : 'none';
  if (!dirty.has(sf)) {
    for (const k of SETTINGS) if (sf[k]) sf[k].value = hike.settings?.[k] ?? DEFAULTS[k] ?? '';
    sf.techniqueMarkers.checked = !!hike.settings?.techniqueMarkers;
    sf.patrolMap.checked = hike.settings?.patrolMap !== false; // Ronde 2 Taak 10: standaard aan
    sf.afstandOverWeg.checked = hike.settings?.afstandOverWeg !== false; // Ronde 2 Taak 15: ontbreekt → aan
    sf.gpsAdaptief.checked = hike.settings?.gpsAdaptief === true; // Na ronde 3: ontbreekt → uit
    sf.risicoStraal.checked = hike.settings?.risicoStraal !== false; // Ronde 5 Taak 5: ontbreekt → aan
    renderAdvies(); // review M3: advies volgt het opnieuw gevulde formulier
    // Ronde 2 Taak 12: power-ups aan/uit + straftijd; zonder instelling uit met de standaard uit K7.
    for (const [k, d] of Object.entries(PU_DEFAULTS)) {
      const p = hike.settings?.powerups?.[k];
      sf[`pu_${k}_aan`].checked = !!p?.aan;
      sf[`pu_${k}_straf`].value = p?.strafMin ?? d;
    }
  }
  for (const i of sf.elements) if (!i.closest('.ht-info, .ht-info__pop')) i.disabled = finished;
  // Ronde 2 Taak 15 (K9), ronde 3 Taak 4 (L3): wedstrijdmodus alleen wijzigen in een concept (met patrouilles: na een vraag).
  const wedstrijd = hike.settings?.wedstrijd === true;
  const slot = st !== 'concept' ? 'Dit kan alleen in een concept.' : '';
  sf.wedstrijd.checked = wedstrijd;
  sf.wedstrijd.disabled = finished || !!slot;
  $('wedstrijd-slot').textContent = slot;
  $('wedstrijd-slot').hidden = !slot;

  renderQr(hike);

  // teams
  $('team-count').textContent = `${teams.length}/${wedstrijd ? MAX_WEDSTRIJD : MAX_PATROUILLES}`;
  $('qr-blad-link').href = `/qr-blad.html?hike=${hike.id}`;
  $('qr-blad-link').parentElement.hidden = !teams.length;
  const ul = $('team-list'); ul.replaceChildren();
  ul.classList.toggle('bh-teams--compact', wedstrijd);
  if (!teams.length) ul.append(el('li', { className: 'bh-leeg ht-muted', textContent: wedstrijd
    ? 'Nog geen patrouilles. Voeg ze hieronder in één keer toe.' : 'Nog geen teams. Voeg hieronder een team toe.' }));
  // Ronde 2 eindreview: zoeken op nummer (alleen wedstrijdmodus). Ronde 3 Taak 11 (G13.3): "Alle aanzetten" in beide modi.
  const aantalUit = teams.filter((t) => t.disabledAt != null).length;
  $('alle-aan-rij').hidden = !(st === 'active' && aantalUit > 0);
  $('btn-alle-aan').dataset.aantal = String(aantalUit);
  $('team-zoek-veld').hidden = !(wedstrijd && teams.length > 0);
  if (wedstrijd) {
    $('teams-wedstrijd-hint').hidden = true;
    for (const t of sorteerTeams(teams, hike)) ul.append(wedstrijdItem(t, st));
    filterTeams();
    $('team-form').hidden = true;
    const bf = $('bulk-form');
    bf.hidden = st !== 'concept' || teams.length >= MAX_WEDSTRIJD;
    if (!dirty.has(bf)) {
      const hoogste = teams.reduce((m, t) => Math.max(m, Number.parseInt(t.name, 10) || 0), 0);
      bf.vanNummer.value = teams.length ? hoogste + 1 : 1;
    }
    bf.aantal.max = String(MAX_WEDSTRIJD - teams.length);
    return;
  }
  $('bulk-form').hidden = true;
  for (const t of teams) ul.append(teamItem(t, st));
  const used = new Set(teams.map((t) => t.color));
  const sel = $('team-form').color; sel.replaceChildren();
  for (const c of Object.keys(TEAM_COLORS)) if (!used.has(c)) sel.append(el('option', { value: c, textContent: TEAM_NAME[c] ?? c }));
  $('team-form').hidden = st !== 'concept' || teams.length >= MAX_PATROUILLES;
  // Ronde 3 Taak 3 (G4): aanwijzing naar de wedstrijdmodus, alleen in een concept in de gewone modus.
  $('teams-wedstrijd-hint').hidden = st !== 'concept';
}

/* ---------------- Ronde 5 Taak 3: QR bij start en finish ---------------- */
const QR_STD = { aan: false, codes: 'twee', minLooptijd: { aan: true, minuten: null }, gpsControle: { aan: true },
  wisselCode: { aan: false }, leidingScant: { aan: false } }; // gelijk aan QR_DEFAULT in server/logic/qr.js
const QR_SUB = ['minLooptijd', 'gpsControle', 'wisselCode', 'leidingScant'];
const qrVan = (hike) => {
  const q = hike.settings?.qr ?? {};
  return { ...QR_STD, ...q, ...Object.fromEntries(QR_SUB.map((k) => [k, { ...QR_STD[k], ...(q[k] ?? {}) }])) };
};
function qrZichtbaarheid() {
  const f = $('qr-form');
  $('qr-opties').hidden = !f.aan.checked;
  $('qr-waarschuwing').hidden = !(f.aan.checked && f.codes.value === 'een');
  $('qr-minuten-veld').hidden = !f.minLooptijd.checked;
}
function renderQr(hike) {
  const f = $('qr-form');
  const q = qrVan(hike);
  const alleenLezen = hike.status === 'finished';
  if (!dirty.has(f)) {
    f.aan.checked = q.aan;
    f.codes.value = q.codes;
    for (const k of QR_SUB) f[k].checked = q[k].aan;
    f.minuten.value = q.minLooptijd.minuten ?? '';
  }
  const voorstel = voorstelMinuten(hike.routeLengthM);
  f.minuten.placeholder = String(voorstel);
  $('qr-voorstel').textContent = `Voorstel: ${voorstel} min (60% van de looptijd bij 4 km per uur). Laat leeg voor het voorstel.`;
  for (const i of f.elements) if (!i.closest('.ht-info, .ht-info__pop')) i.disabled = alleenLezen;
  $('qr-alleenlezen').hidden = !alleenLezen;
  $('qr-chip').textContent = q.aan ? 'Aan' : 'Uit';
  $('qr-chip').className = `ht-chip ${q.aan ? 'ht-chip--goed' : 'ht-chip--rust'}`;
  $('qr-acties').hidden = !q.aan;
  $('qr-nieuw').hidden = alleenLezen;
  $('qr-afdrukken').href = `/qr-blad.html?hike=${hike.id}&soort=startfinish`;
  qrZichtbaarheid();
}
function wireQr() {
  const f = $('qr-form');
  f.addEventListener('input', () => { dirty.add(f); qrZichtbaarheid(); });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const m = f.minuten.value.trim();
    const qr = { aan: f.aan.checked, codes: f.codes.value === 'een' ? 'een' : 'twee',
      minLooptijd: { aan: f.minLooptijd.checked, minuten: m === '' ? null : Number(m) },
      gpsControle: { aan: f.gpsControle.checked }, wisselCode: { aan: f.wisselCode.checked }, leidingScant: { aan: f.leidingScant.checked } };
    if (await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body: { settings: { qr } } })) {
      say('QR-instellingen opgeslagen'); dirty.delete(f); await reload();
    }
  });
  $('qr-nieuw').addEventListener('click', async () => {
    if (!confirm('Nieuwe codes maken? Oude afgedrukte codes werken daarna niet meer.')) return;
    if (await api(`/api/hikes/${hikeId}/qr/nieuw`, { method: 'POST' })) say('Nieuwe codes gemaakt. Druk ze opnieuw af.');
  });
}

const qrUrls = new Map(); // teamId -> {code, url}
function dropQr(teamId) {
  const q = qrUrls.get(teamId);
  if (q) { URL.revokeObjectURL(q.url); qrUrls.delete(teamId); }
}
async function loadQr(t, img) {
  const q = qrUrls.get(t.id);
  if (q?.code === t.code) { img.src = q.url; return; }
  try {
    const r = await fetch(`/api/teams/${t.id}/qr.svg`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) throw new Error(`Fout ${r.status}`);
    const url = URL.createObjectURL(await r.blob());
    const cur = qrUrls.get(t.id);
    if (cur?.code === t.code) { URL.revokeObjectURL(url); img.src = cur.url; return; } // overlap
    dropQr(t.id);
    qrUrls.set(t.id, { code: t.code, url }); img.src = url;
  } catch (e) {
    img.replaceWith(el('span', { className: 'bh-qr bh-qr--fout', textContent: `QR laden mislukt (${e.message})` }));
  }
}

/** Ronde 2 eindreview: wedstrijdlijst filteren op nummer (alleen de rijen verbergen). */
function filterTeams() {
  const q = $('team-zoek').value;
  for (const li of $('team-list').children) if (li.dataset.nr != null) li.hidden = !pastBijNummer(li.dataset.nr, q);
}

/** Ronde 2 Taak 15: compacte rij voor de wedstrijdmodus (geen QR hier; die staan op het QR-blad). */
function wedstrijdItem(t, st) {
  const uit = st === 'active' && t.disabledAt != null;
  const acties = el('div', { className: 'bh-rij__acties' });
  if (st === 'active') {
    const knop = el('button', { type: 'button', className: `ht-btn ${uit ? 'ht-btn--primair' : 'ht-btn--secundair'} ht-btn--klein`,
      textContent: uit ? 'Aanzetten' : 'Uitzetten' });
    knop.addEventListener('click', async () => {
      if (!uit && !confirm(`${weergaveNaam(t, state.hike)} uitzetten? De patrouille verdwijnt van de kaart en kan niet meer inloggen.`)) return;
      if (await api(`/api/teams/${t.id}/${uit ? 'enable' : 'disable'}`, { method: 'POST' })) {
        say(`${weergaveNaam(t, state.hike)} ${uit ? 'doet weer mee' : 'doet niet meer mee'}`);
        await reload();
      }
    });
    acties.append(knop);
  }
  if (st === 'concept') {
    const del = el('button', { type: 'button', className: 'ht-btn ht-btn--gevaar ht-btn--klein', textContent: 'Verwijderen',
      ariaLabel: `${weergaveNaam(t, state.hike)} verwijderen` });
    del.addEventListener('click', async () => {
      if (!confirm(`${weergaveNaam(t, state.hike)} verwijderen?`)) return;
      if (await api(`/api/teams/${t.id}`, { method: 'DELETE' })) await reload();
    });
    acties.append(del);
  }
  const li = el('li', { className: `bh-rij${uit ? ' bh-team--uit' : ''}` },
    el('span', { className: 'bh-rij__nr', textContent: t.name }),
    el('code', { className: 'bh-rij__code', textContent: t.code }),
    uit ? el('span', { className: 'bh-team__uit', textContent: 'Doet niet mee' }) : '',
    acties);
  li.dataset.nr = String(t.name);
  return li;
}

function teamItem(t, st) {
  const disc = el('span', { className: `ht-schijf ht-team ht-team--${t.color}`, textContent: TEAM_LETTER[t.color] ?? '?' });
  disc.setAttribute('aria-hidden', 'true');
  const name = el('input', { className: 'ht-invoer', value: t.name, maxLength: 40, disabled: st === 'finished', ariaLabel: 'Teamnaam' });
  name.addEventListener('change', async () => {
    if (await api(`/api/teams/${t.id}`, { method: 'PATCH', body: { name: name.value } })) say('Teamnaam opgeslagen');
    await reload();
  });
  const img = el('img', { className: 'bh-qr', width: 132, height: 132, alt: `QR-code voor ${t.name}` });
  loadQr(t, img);
  const code = el('code', { className: 'bh-code', textContent: t.code });
  const actions = el('div', { className: 'bh-acties' });
  if (st !== 'finished') {
    const nc = el('button', { type: 'button', className: 'ht-btn ht-btn--secundair ht-btn--klein', textContent: 'Nieuwe code' });
    nc.addEventListener('click', async () => {
      if (!confirm(`Nieuwe code voor ${t.name}? De oude code en QR werken dan niet meer.`)) return;
      if (await api(`/api/teams/${t.id}/new-code`, { method: 'POST' })) { dropQr(t.id); await reload(); }
    });
    actions.append(nc);
  }
  // Ronde 2 Taak 9 (F14, K6): bij een actieve hike een patrouille aan- of uitzetten.
  const uit = st === 'active' && t.disabledAt != null;
  if (st === 'active') {
    const knop = el('button', { type: 'button', className: `ht-btn ${uit ? 'ht-btn--primair' : 'ht-btn--secundair'} ht-btn--klein`,
      textContent: uit ? 'Aanzetten' : 'Uitzetten' });
    knop.addEventListener('click', async () => {
      if (!uit && !confirm(`${t.name} uitzetten? De patrouille verdwijnt van de kaart en kan niet meer inloggen.`)) return;
      if (await api(`/api/teams/${t.id}/${uit ? 'enable' : 'disable'}`, { method: 'POST' })) {
        say(uit ? `${t.name} doet weer mee` : `${t.name} doet niet meer mee`);
        await reload();
      }
    });
    actions.append(knop);
  }
  if (st === 'concept') {
    const del = el('button', { type: 'button', className: 'ht-btn ht-btn--gevaar ht-btn--klein', textContent: 'Verwijderen' });
    del.addEventListener('click', async () => {
      if (!confirm(`Team ${t.name} verwijderen?`)) return;
      if (await api(`/api/teams/${t.id}`, { method: 'DELETE' })) { dropQr(t.id); await reload(); }
    });
    actions.append(del);
  }
  return el('li', { className: `ht-kaart bh-team${uit ? ' bh-team--uit' : ''}` },
    el('div', { className: 'bh-team__kop' }, disc, el('span', { className: 'bh-team__kleur', textContent: TEAM_NAME[t.color] ?? t.color }),
      uit ? el('span', { className: 'bh-team__uit', textContent: 'Doet niet mee' }) : ''),
    name,
    el('div', { className: 'bh-team__body' },
      el('div', { className: 'bh-qrvlak' }, img),
      el('div', { className: 'bh-team__info' },
        el('div', { className: 'bh-team__code' }, el('span', { className: 'ht-veld__label', textContent: 'Code' }), code), actions)));
}

// Ronde 5 Taak 5: risico per checkpoint. Teksten gelijk aan redenTekst in server/logic/risico.js.
const RISICO_REDEN = { 'onder bomen': 'onder bomen', bosrand: 'aan de bosrand', hoogbouw: 'tussen hoge gebouwen', bebouwing: 'tussen gebouwen',
  'eigen kaart: slecht': 'eigen metingen: slecht' };
const RISICO_CHIP = { hoog: 'ht-chip--fout', midden: 'ht-chip--let-op' };
/** "Risico: hoog — onder bomen, tussen hoge gebouwen"; null bij laag of onbekend (P8). */
function risicoTekst(cp) {
  if (cp.risico !== 'hoog' && cp.risico !== 'midden') return null; // P8: laag en onbekend tonen niets
  const r = (cp.risicoRedenen ?? []).map((x) => RISICO_REDEN[x] ?? x);
  return `Risico: ${cp.risico}${r.length ? ` — ${r.join(', ')}` : ''}`;
}

function cpIcon(seq, editable, risico, post = false) {
  const ring = risico === 'hoog' || risico === 'midden' ? ` class="ht-risico-ring--${risico}"` : '';
  // Ronde 6 Taak 3: een post krijgt een eigen teken (tent met vlaggetje) naast het nummer.
  const teken = post ? `<i class="cp-marker__post" title="Post">${icon('post')}</i>` : '';
  return L.divIcon({ className: `cp-marker${editable ? ' editable' : ''}${post ? ' cp-marker--post' : ''}`, html: `<span${ring}>${Number(seq) + 1}</span>${teken}`,
    iconSize: [32, 32], iconAnchor: [16, 16] });
}

/** Eén regel boven de kaart en de lijst onder de kaart (alleen checkpoints met hoog of midden risico). */
function renderRisico() {
  const { hike, checkpoints } = state;
  const regel = $('risico-regel'), details = $('risico-details'), lijst = $('risico-lijst');
  lijst.replaceChildren();
  if (!checkpoints.length) { regel.hidden = true; details.hidden = true; return; }
  regel.hidden = false;
  if (checkpoints.every((c) => !c.risico)) {
    regel.textContent = 'Risico onbekend: werk de kaartdata bij';
    regel.className = 'bh-hulp ht-muted';
    details.hidden = true;
    return;
  }
  const hoog = checkpoints.filter((c) => c.risico === 'hoog').length;
  const aan = hike.settings?.risicoStraal !== false;
  regel.className = 'bh-hulp';
  regel.textContent = `${hoog} ${hoog === 1 ? 'checkpoint' : 'checkpoints'} met hoog risico${aan ? ' (straal +10 m)' : ''}`;
  const opvallend = checkpoints.filter((c) => c.risico === 'hoog' || c.risico === 'midden');
  details.hidden = !opvallend.length;
  $('risico-samenvatting').textContent = `Risico per checkpoint (${opvallend.length})`;
  for (const cp of opvallend) {
    lijst.append(el('li', {},
      el('span', { className: `ht-chip ${RISICO_CHIP[cp.risico]}`, textContent: cp.risico }),
      el('span', { textContent: `Checkpoint ${cp.seq + 1}: ${risicoTekst(cp)}` })));
  }
}

function initMap() {
  map = L.map('map');
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'osm-laag', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers' });
  const pdok = L.tileLayer('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 19, attribution: 'Luchtfoto &copy; <a href="https://www.pdok.nl">PDOK</a>' });
  osm.addTo(map);
  L.control.layers({ 'Kaart (OSM)': osm, 'Luchtfoto (PDOK)': pdok }).addTo(map);
  map.setView([52.2, 4.98], 13);
  cpLayer = L.layerGroup().addTo(map);
  // Popup sluiten door op de kaart te klikken en dubbelklik-zoom mogen geen checkpoint toevoegen.
  let popupAt = 0, clickTimer = null;
  map.on('popupopen popupclose', () => { popupAt = Date.now(); });
  map.on('dblclick', () => { clearTimeout(clickTimer); clickTimer = null; });
  map.on('click', (ev) => {
    if (Date.now() - popupAt < 400 || map.getContainer().querySelector('.leaflet-popup')) return;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { clickTimer = null; addAt(ev.latlng); }, 300);
  });
}

/** Afstand (m) van een punt tot de routelijn. */
function distToRoute(latlng) {
  const route = state.hike.route ?? [];
  const p = map.latLngToLayerPoint(latlng);
  let best = Infinity, bestPt = null;
  for (let i = 1; i < route.length; i++) {
    const a = map.latLngToLayerPoint(route[i - 1]), b = map.latLngToLayerPoint(route[i]);
    const c = L.LineUtil.closestPointOnSegment(p, a, b), d = c.distanceTo(p);
    if (d < best) { best = d; bestPt = c; }
  }
  return bestPt ? map.distance(latlng, map.layerPointToLatLng(bestPt)) : Infinity;
}

async function addAt(latlng) {
  if (state?.hike.status !== 'concept' || !state.hike.route || computing || dragging) return;
  const d = distToRoute(latlng);
  if (d > 50 && !confirm(`Dit punt ligt ${Math.round(d)} m van de route. Toch een checkpoint toevoegen?`)) return;
  const r = await api(`/api/hikes/${hikeId}/checkpoints`, { method: 'POST',
    body: { lat: latlng.lat, lon: latlng.lng, snap: true } });
  if (!r) return;
  await reload();
  const cp = state.checkpoints.find((c) => c.id === r.id);
  if (cp?.source === 'manual') say('Checkpoint toegevoegd, maar geen kruispunt in de buurt gevonden: geplaatst op de aangeklikte plek.', true);
  else say('Checkpoint toegevoegd');
}

let fitted = false;
function renderMap() {
  if (!map) initMap();
  const { hike, checkpoints } = state;
  if (routeLine) routeLine.remove();
  routeLine = hike.route?.length ? L.polyline(hike.route, { color: getComputedStyle(document.documentElement).getPropertyValue('--den').trim(), weight: 4, opacity: 0.9 }).addTo(map) : null;
  if (routeLine && !fitted) { map.fitBounds(routeLine.getBounds(), { padding: [20, 20] }); fitted = true; }
  cpLayer.clearLayers();
  const editable = hike.status === 'concept';
  for (const cp of checkpoints) {
    const m = L.marker([cp.lat, cp.lon], { icon: cpIcon(cp.seq, editable, cp.risico, cp.post), draggable: editable, title: `Checkpoint ${cp.seq + 1}${cp.post ? ' (post)' : ''}` });
    const box = el('div', { className: 'cp-popup' },
      el('strong', { textContent: `Checkpoint ${cp.seq + 1}` }),
      el('div', { textContent: `Bron: ${SOURCE[cp.source] ?? cp.source ?? '-'}` }),
      cp.routeDistanceM != null ? el('div', { textContent: `Op ${(cp.routeDistanceM / 1000).toFixed(2)} km` }) : null,
      risicoTekst(cp) ? el('div', { textContent: risicoTekst(cp) }) : null,
      cp.techniqueLabel && !editable ? el('div', { textContent: `Einde routetechniek: ${cp.techniqueLabel}` }) : null);
    if (editable && cp.seq > 0) box.append(techniqueEditor(cp));
    if (hike.status !== 'finished') box.append(postEditor(cp, hike));
    else if (cp.post) box.append(el('div', { textContent: `Post${cp.postInstellingen?.naam ? `: ${cp.postInstellingen.naam}` : ''}` }));
    if (editable) {
      const del = el('button', { type: 'button', className: 'ht-btn ht-btn--gevaar ht-btn--klein', textContent: 'Verwijderen' });
      del.addEventListener('click', async () => {
        if (await api(`/api/checkpoints/${cp.id}`, { method: 'DELETE' })) { say('Checkpoint verwijderd'); await reload(); }
      });
      box.append(del);
    }
    // Eindreview I4: pop-up past binnen een smalle kaart (375 px) en blijft rechts van de zoomknoppen.
    m.bindPopup(box, { maxWidth: popupBreedte(), minWidth: 0, autoPanPaddingTopLeft: [60, 16], autoPanPaddingBottomRight: [12, 16] });
    m.on('popupopen', (e) => { const b = popupBreedte(); if (e.popup.options.maxWidth !== b) { e.popup.options.maxWidth = b; e.popup.update(); } });
    if (cp.techniqueLabel) m.bindTooltip(alsTekst(cp.techniqueLabel), { permanent: true, direction: 'top', offset: [0, -16], className: 'cp-techniek' });
    m.on('dragstart', () => { dragging = true; });
    m.on('dragend', async () => {
      const p = m.getLatLng();
      dragging = false;
      if (pendingRender) { pendingRender = false; render(); }
      if (await api(`/api/checkpoints/${cp.id}`, { method: 'PATCH', body: { lat: p.lat, lon: p.lng } })) say('Checkpoint verplaatst');
      await reload();
    });
    cpLayer.addLayer(m);
  }
  $('cp-count').textContent = `${checkpoints.length} checkpoints`;
  renderRisico();
}

/** Uitbreiding Taak 12: "Einde routetechniek" + naam per checkpoint (niet op het eerste checkpoint). */
function techniqueEditor(cp) {
  const check = el('input', { type: 'checkbox', checked: !!cp.techniqueLabel });
  const name = el('input', { className: 'ht-invoer', value: cp.techniqueLabel ?? '', maxLength: 40, placeholder: 'bv. Kompasroute' });
  name.setAttribute('aria-label', 'Naam routetechniek');
  const save = el('button', { type: 'button', className: 'ht-btn ht-btn--secundair ht-btn--klein', textContent: 'Opslaan' });
  const extra = el('div', { className: 'cp-popup__techniekveld' }, name, save);
  extra.hidden = !check.checked;
  const store = async (techniqueLabel) => {
    if (await api(`/api/checkpoints/${cp.id}`, { method: 'PATCH', body: { techniqueLabel } })) {
      say(techniqueLabel ? 'Routetechniek opgeslagen' : 'Routetechniek verwijderd');
      await reload();
    }
  };
  check.addEventListener('change', () => {
    extra.hidden = !check.checked;
    if (check.checked) name.focus(); else if (cp.techniqueLabel) store(null);
  });
  save.addEventListener('click', () => store(name.value));
  name.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') store(name.value); });
  return el('div', { className: 'cp-popup__techniek' },
    el('label', { className: 'ht-schakel' }, check, el('span', { className: 'ht-schakel__baan' }), 'Einde routetechniek'), extra);
}

/* Ronde 6 Taak 3 (J1–J4, J11, J15, Q6): "Dit is een post" en de instellingen van de post. */
const POST_WAARSCHUWING = 'Bij een verplichte post kan de patrouille alleen via GPS bezocht worden. Zet de QR-code of de postleiding aan.';
const POST_STANDAARD = { naam: null, straalM: 30, pauze: false, start: { gps: true, qr: true, leiding: true },
  einde: { weglopen: true, leiding: true }, maxMin: null, verplicht: false, alleenOpLocatie: false, bedienAfstandM: 100 };

function postEditor(cp, hike) {
  const o = cp.postInstellingen ?? {};
  // Altijd aanvullen met de standaard, zodat een onvolledige opgeslagen instelling de kaart niet breekt.
  const p = { ...POST_STANDAARD, ...o, start: { ...POST_STANDAARD.start, ...(o.start ?? {}) }, einde: { ...POST_STANDAARD.einde, ...(o.einde ?? {}) } };
  const schakel = (tekst, aan) => {
    const input = el('input', { type: 'checkbox', checked: !!aan });
    return { input, label: el('label', { className: 'ht-schakel' }, input, el('span', { className: 'ht-schakel__baan' }), tekst) };
  };
  const getal = (tekst, waarde, min, max, leeg) => {
    const input = el('input', { className: 'ht-invoer', type: 'number', inputMode: 'numeric', min, max, value: waarde ?? '', placeholder: leeg ?? '' });
    return { input, label: el('label', { className: 'cp-post__veld' }, el('span', { textContent: tekst }), input) };
  };
  const isPost = schakel('Dit is een post', cp.post);
  const naam = el('input', { className: 'ht-invoer', value: p.naam ?? '', maxLength: 40, placeholder: 'bv. Knopen leggen' });
  const straal = getal('Hoe ver om de post heen telt (meter, 10 tot 100)', p.straalM, 10, 100);
  const pauze = schakel('Klok stilzetten op de post', p.pauze);
  const sGps = schakel('Als de patrouille bij de post is (GPS)', p.start.gps);
  const sQr = schakel('Als de patrouille de QR-code van de post scant', p.start.qr);
  const sLeiding = schakel('Als de postleiding op de knop drukt', p.start.leiding);
  const eWeg = schakel('Als de patrouille weer wegloopt', p.einde.weglopen);
  const eLeiding = schakel('Als de postleiding op de knop drukt', p.einde.leiding);
  const max = getal('Klok uiterlijk weer aan na (minuten, leeg = geen grens)', p.maxMin, 1, 120, 'geen grens');
  const verplicht = schakel('Verplicht: de patrouille moet langs deze post', p.verplicht);
  const opLocatie = schakel('Alleen bedienen op de post', p.alleenOpLocatie);
  const bedien = getal('Afstand voor bedienen (meter, 25 tot 500)', p.bedienAfstandM, 25, 500);
  const waarschuwing = el('p', { className: 'cp-post__waarschuwing', textContent: POST_WAARSCHUWING, role: 'status' });
  const opslaan = el('button', { type: 'button', className: 'ht-btn ht-btn--primair ht-btn--klein', textContent: 'Post opslaan' });
  const qr = el('a', { className: 'ht-btn ht-btn--secundair ht-btn--klein', href: `/qr-blad.html?hike=${hike.id}&soort=post`,
    target: '_blank', rel: 'noopener', textContent: 'QR-codes van de posten afdrukken' });
  qr.hidden = !cp.post;
  const pauzeDeel = el('div', { className: 'cp-post__groep' },
    el('strong', { textContent: 'De klok stopt:' }), sGps.label, sQr.label, sLeiding.label,
    el('strong', { textContent: 'De klok loopt weer:' }), eWeg.label, eLeiding.label, max.label);
  const bedienDeel = el('div', { className: 'cp-post__groep' }, bedien.label);
  const instellingen = el('div', { className: 'cp-post__instellingen' },
    el('label', { className: 'cp-post__veld' }, el('span', { textContent: 'Naam van de post' }), naam),
    straal.label, pauze.label, pauzeDeel, verplicht.label, waarschuwing, opLocatie.label, bedienDeel, opslaan);
  const ververs = () => {
    instellingen.hidden = !isPost.input.checked;
    pauzeDeel.hidden = !pauze.input.checked;
    bedienDeel.hidden = !opLocatie.input.checked;
    waarschuwing.hidden = !(verplicht.input.checked && !sQr.input.checked && !sLeiding.input.checked);
  };
  // Q6 beveiliging 3: verplicht aanzetten zet QR en postleiding aan (daarna weer uit te zetten).
  verplicht.input.addEventListener('change', () => { if (verplicht.input.checked) { sQr.input.checked = true; sLeiding.input.checked = true; } });
  for (const s of [pauze, verplicht, opLocatie, sQr, sLeiding]) s.input.addEventListener('change', ververs);
  const num = (i) => (i.value.trim() === '' ? null : Number(i.value));
  const bewaar = async (post) => {
    const body = { post };
    if (post) body.instellingen = { naam: naam.value, straalM: num(straal.input) ?? 30, pauze: pauze.input.checked,
      start: { gps: sGps.input.checked, qr: sQr.input.checked, leiding: sLeiding.input.checked },
      einde: { weglopen: eWeg.input.checked, leiding: eLeiding.input.checked }, maxMin: num(max.input),
      verplicht: verplicht.input.checked, alleenOpLocatie: opLocatie.input.checked, bedienAfstandM: num(bedien.input) ?? 100 };
    const r = await api(`/api/checkpoints/${cp.id}/post`, { method: 'PUT', body });
    if (!r) { if (!post) isPost.input.checked = true; ververs(); return; }
    say(post ? (r.waarschuwing ? `Post opgeslagen. ${r.waarschuwing}` : 'Post opgeslagen') : 'Dit checkpoint is geen post meer', !!r.waarschuwing);
    await reload();
  };
  isPost.input.addEventListener('change', () => { ververs(); if (!isPost.input.checked && cp.post) bewaar(false); });
  opslaan.addEventListener('click', () => bewaar(true));
  ververs();
  return el('div', { className: 'cp-post' }, isPost.label, instellingen, qr);
}

// Na ronde 3: algemeen, anoniem beeld van de GPS-nauwkeurigheid over de laatste 3 afgeronde hikes.
let accOverzicht = null;
const BAND_LABEL = ['tot 5 m', '5 tot 10 m', '10 tot 20 m', '20 tot 50 m', 'meer dan 50 m'];

const M = (v) => `${Number(v).toLocaleString('nl-NL')}\u00a0m`; // harde spatie: "43 m" breekt niet af
const aantal = (v) => Number(v).toLocaleString('nl-NL');

/** Adviesregels (DECISIONS "Na ronde 3: GPS-nauwkeurigheid", review ronde 1). Leeg veld → geen regel. */
function accAdvies(o, form) {
  const veld = (k) => {
    const f = form[k]; const v = Number(f?.value);
    return f && f.value !== '' && Number.isFinite(v) ? { v, min: Number(f.min), max: Number(f.max) } : null;
  };
  const uit = [];
  // Negeer locaties: hoeveel metingen gooi je weg? Schatting uit de cumulatieve verdeling (drempel ≤ waarde).
  const neg = veld('maxAccuracyM');
  if (neg && o.cumul?.length) {
    const onder = o.cumul.filter((c) => c.tot <= neg.v).at(-1);
    const weg = onder ? 100 - onder.pct : null;
    let t = weg == null ? `Negeer locaties die onzekerder zijn dan: nu ${M(neg.v)}.`
      : `Negeer locaties die onzekerder zijn dan: met ${M(neg.v)} gooi je ${weg ? `tot ${weg}%` : 'bijna geen'} van de metingen weg.`;
    if (weg == null || weg > 10) {
      const grens = Math.min(100, neg.max || 200);
      const beter = o.cumul.find((c) => c.pct >= 90 && c.tot > neg.v && c.tot <= grens);
      if (beter) t += ` Overweeg ${M(beter.tot)}.`;
    }
    uit.push(t + ' Hoger is niet altijd beter: dan kunnen onzekere plekken ook kruispunten afstrepen.');
  }
  // Afstreepstraal: de afstand van het kruispunt tot het stukje tussen twee metingen moet binnen de straal vallen.
  const rad = veld('radiusM');
  if (rad) {
    // Boven 25 m telt ook een pad naast het kruispunt; daarom nooit meer dan 25 m aanraden (één boodschap).
    const min = Math.max(rad.min || 5, Math.min(25, rad.max || 50, o.p90M));
    let t;
    if (rad.v < min) t = `Afstreepstraal: nu ${M(rad.v)} — overweeg ${M(min)}, anders mist de app kruispunten.`;
    else if (rad.v > 25) t = `Afstreepstraal: nu ${M(rad.v)} — dat is groot: dan telt ook een pad vlak naast het kruispunt. Meestal is ${M(min)} genoeg.`;
    else t = `Afstreepstraal: nu ${M(rad.v)} — dat is ruim genoeg.`;
    if (o.p90M > 25) t += ' De GPS was soms erg onnauwkeurig; een grotere straal lost dat niet op.';
    uit.push(t);
  }
  // Marge: de app volgt metingen tot 2 × de marge (tracking.js), dus p90 / 2 is genoeg.
  const marge = veld('matchToleranceM');
  if (marge) {
    const min = Math.max(marge.min || 1, Math.ceil(o.p90M / 2));
    let t = marge.v >= min ? `Marge voor kruispunten en voortgang: nu ${M(marge.v)} — dat is ruim genoeg.`
      : `Marge voor kruispunten en voortgang: nu ${M(marge.v)} — overweeg minstens ${M(min)}.`;
    if (marge.v > 25) t += ' Let op: met een marge boven 25 m neemt opnieuw berekenen ook kruispunten naast de route mee.';
    uit.push(t);
  }
  return uit;
}

function renderAdvies() {
  const ul = document.querySelector('#acc-overzicht .bh-acc__advies');
  if (!ul || !accOverzicht || accOverzicht.leeg || accOverzicht.teWeinig) return;
  // Alleen regels herschrijven die echt veranderen: de live region leest anders alles opnieuw voor.
  const regels = accAdvies(accOverzicht, $('settings-form'));
  regels.forEach((t, i) => {
    const li = ul.children[i];
    if (!li) ul.append(el('li', { textContent: t }));
    else if (li.textContent !== t) li.textContent = t;
  });
  while (ul.children.length > regels.length) ul.lastElementChild.remove();
}

function renderAccuracy() {
  const box = $('acc-overzicht'); const o = accOverzicht;
  if (!box) return;
  if (!o) { box.replaceChildren(el('p', { className: 'ht-muted', textContent: 'Kon de metingen niet laden.' })); return; }
  if (o.leeg) {
    box.replaceChildren(el('p', { className: 'ht-muted',
      textContent: 'Nog geen metingen. Na de eerste afgeronde hike zie je hier hoe nauwkeurig de GPS was.' }));
    return;
  }
  if (o.teWeinig) {
    box.replaceChildren(el('p', { className: 'ht-muted',
      textContent: 'Nog te weinig metingen voor een algemeen beeld. Dat kan pas met metingen van minstens 3 patrouilles.' }));
    return;
  }
  const datum = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : 'zonder datum');
  const bron = el('ul', { className: 'bh-acc__bron ht-muted' },
    ...o.hikes.map((h) => el('li', { textContent: `${h.name} (${datum(h.date)}): ${aantal(h.n)} metingen`
      + (h.medianM != null ? `, de helft binnen ${M(h.medianM)}, 9 van de 10 binnen ${M(h.p90M)}` : '') })),
    el('li', { textContent: `Samen ${aantal(o.n)} metingen van patrouilles.` }));
  const kern = el('ul', { className: 'bh-acc__kern' },
    el('li', { textContent: `De helft van de metingen was nauwkeuriger dan ${M(o.medianM)}.` }),
    el('li', { textContent: `9 van de 10 metingen: nauwkeuriger dan ${M(o.p90M)}.` }),
    el('li', { textContent: `19 van de 20 metingen: nauwkeuriger dan ${M(o.p95M)}.` }));
  const banden = el('div', { className: 'bh-acc__banden' });
  banden.setAttribute('role', 'list'); banden.setAttribute('aria-label', 'Verdeling van de metingen');
  o.banden.forEach((b, i) => {
    const rij = el('div', { className: 'bh-acc__rij' },
      el('span', { textContent: BAND_LABEL[i] }),
      el('span', { className: 'bh-acc__balk' }, el('span', { style: `width:${b.pct}%` })),
      el('span', { textContent: `${b.pct}%` }));
    rij.setAttribute('role', 'listitem'); rij.children[1].setAttribute('aria-hidden', 'true');
    banden.append(rij);
  });
  const advies = el('ul', { className: 'bh-acc__advies', id: 'acc-advies' });
  advies.setAttribute('aria-live', 'polite');
  box.replaceChildren(bron, kern,
    el('p', { className: 'bh-acc__sub', textContent: 'Hoe vaak hoe nauwkeurig' }), banden,
    el('p', { className: 'bh-acc__sub', textContent: 'Advies voor de instellingen' }), advies,
    el('p', { className: 'ht-muted bh-hulp', textContent: 'Een advies, de app verandert niets zelf. Hoe nauwkeurig een plek is, meldt de telefoon zelf.' }));
  renderAdvies();
}

async function loadAccuracy() {
  accOverzicht = await api('/api/hikes/accuracy-overzicht');
  renderAccuracy();
}

function wireDetail() {
  for (const id of ['meta-form', 'settings-form']) $(id).addEventListener('input', (ev) => dirty.add(ev.currentTarget));
  $('meta-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body: { name: f.name.value, date: f.date.value } })) {
      say('Opgeslagen'); dirty.delete(f); await reload();
    }
  });
  const lifecycle = (id, action, confirmText, after) => $(id).addEventListener('click', async () => {
    const vraag = confirmText ? await confirmText() : '';
    if (vraag && !confirm(vraag)) return;
    const r = await api(`/api/hikes/${hikeId}${action}`, { method: action ? 'POST' : 'DELETE' });
    if (r) { if (after) after(); else { say('Gelukt'); await reload(); } }
  });
  // Ronde 2 Taak 9: niet-aangemelde patrouilles doen na activeren niet mee → eerst vragen (actuele stand ophalen).
  lifecycle('btn-activate', '/activate', async () => {
    const d = await api(`/api/hikes/${hikeId}`);
    const los = (d?.teams ?? state.teams).filter((t) => t.claimedAt == null);
    if (!los.length) return '';
    // Ronde 2 Taak 15: in de wedstrijdmodus "Patrouille 12"; bij meer dan 8 alleen de eerste 8 en "en nog N".
    const h = d?.hike ?? state.hike;
    const namen = sorteerTeams(los, h).map((t) => weergaveNaam(t, h));
    const lijst = namen.length > 8 ? `${namen.slice(0, 8).join(', ')} en nog ${namen.length - 8}` : namen.join(', ');
    return `${los.length === 1 ? '1 patrouille is' : `${los.length} patrouilles zijn`} nog niet aangemeld: `
      + `${lijst}. ${los.length === 1 ? 'Die doet' : 'Die doen'} dan niet mee. `
      + 'Je kunt ze later weer aanzetten. Toch starten?';
  });
  lifecycle('btn-finish', '/finish', () => 'Na afronden gaat de hike naar het archief en kun je niets meer wijzigen.',
    () => { location.href = `/hike.html?id=${hikeId}`; });
  lifecycle('btn-delete', '', () => `Hike "${state.hike.name}" definitief verwijderen? Dit kan niet ongedaan worden.`,
    () => { location.href = '/beheer.html'; });

  // Ronde 2 eindreview: alle uitgezette patrouilles in één keer aanzetten (één aanroep, één herlaadronde).
  $('btn-alle-aan').addEventListener('click', async () => {
    const n = Number($('btn-alle-aan').dataset.aantal) || 0;
    if (!confirm(`${n === 1 ? '1 patrouille' : `${n} patrouilles`} weer aanzetten? Ze kunnen dan weer inloggen en staan weer op de kaart.`)) return;
    const r = await api(`/api/hikes/${hikeId}/teams/enable-all`, { method: 'POST' });
    if (r) { say(r.aangezet === 1 ? '1 patrouille doet weer mee' : `${r.aangezet} patrouilles doen weer mee`); await reload(); }
  });
  $('team-zoek').addEventListener('input', filterTeams);

  $('gpx-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const text = await file.text();
    ev.target.value = '';
    if (state.checkpoints.length
      && !confirm('Er zijn al checkpoints: bestaande checkpoints worden verwijderd. Nieuwe route uploaden?')) return;
    const data = await api(`/api/hikes/${hikeId}/gpx`, { method: 'POST', body: text, type: 'application/gpx+xml' });
    if (!data) return;
    say(`Route geladen: ${data.points} punten, ${(data.lengthM / 1000).toFixed(1)} km. Bereken nu de kruispunten.`);
    fitted = false; await reload();
  });
  $('btn-compute').addEventListener('click', async () => {
    if (state.checkpoints.length && !confirm('Bestaande checkpoints worden vervangen. Doorgaan?')) return;
    showCompute({ state: 'bezig', procent: 0, message: 'Kaartdata ophalen' });
    const r = await api(`/api/hikes/${hikeId}/checkpoints/compute`, { method: 'POST' });
    if (!r) { showCompute(null); return; }
    followCompute(r.job);
  });
  // Na herladen of op een tweede apparaat: een lopende berekening ook tonen.
  api(`/api/hikes/${hikeId}/checkpoints/compute`, {}, () => true).then((j) => { if (j?.state === 'bezig') followCompute(j); });

  $('settings-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const settings = {};
    for (const k of SETTINGS) { const v = ev.target[k]?.value; if (v !== '' && v != null) settings[k] = Number(v); }
    settings.techniqueMarkers = ev.target.techniqueMarkers.checked;
    settings.patrolMap = ev.target.patrolMap.checked;
    settings.afstandOverWeg = ev.target.afstandOverWeg.checked;
    settings.risicoStraal = ev.target.risicoStraal.checked;
    // Ronde 4 Taak 12: alleen meesturen als de schakelaar er is; anders blijft de opgeslagen waarde staan.
    if (state?.functies?.gpsAdaptief === true) settings.gpsAdaptief = ev.target.gpsAdaptief.checked;
    settings.powerups = Object.fromEntries(Object.entries(PU_DEFAULTS).map(([k, d]) => {
      const v = ev.target[`pu_${k}_straf`].value;
      return [k, { aan: ev.target[`pu_${k}_aan`].checked, strafMin: v === '' ? d : Number(v) }];
    }));
    if (await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body: { settings } })) {
      say('Instellingen opgeslagen'); dirty.delete(ev.target); andereWijziging = false; await reload();
    }
  });

  // Ronde 2 Taak 15: wedstrijdmodus direct opslaan (los van "Instellingen opslaan"); de server zet dan ook afstand over de weg uit.
  // Ronde 2 Taak 15: wedstrijdmodus direct opslaan (los van "Instellingen opslaan"). Andere, nog niet opgeslagen velden
  // blijven staan: alleen de schakelaars die de server mee verandert (wedstrijd, afstandOverWeg) worden bijgewerkt.
  let andereWijziging = false; // onopgeslagen wijziging in een ander veld dan de wedstrijdschakelaar
  $('settings-form').addEventListener('input', (ev) => { if (['radiusM', 'maxAccuracyM', 'matchToleranceM'].includes(ev.target.name) && accOverzicht) renderAdvies(); });
  $('settings-form').addEventListener('input', (ev) => { if (ev.target.name !== 'wedstrijd') andereWijziging = true; });
  // Ronde 3 Taak 4 (L3): zijn er al patrouilles, dan eerst een vraag; ja → de server verwijdert ze in dezelfde stap.
  const wedDialoog = $('wedstrijd-dialoog');
  const vraagVerwijderen = (n) => new Promise((resolve) => {
    $('wedstrijd-dialoog-tekst').textContent =
      `Weet je het zeker? ${n === 1 ? 'De patrouille die je nu hebt ingevuld wordt' : `Alle ${n} patrouilles die je nu hebt ingevuld worden`} verwijderd.`;
    // Op submit (knop) en cancel (Esc) reageren i.p.v. op 'close': dat laatste kwam in de ingebouwde browser niet altijd door.
    const form = wedDialoog.querySelector('form');
    const klaar = (ja) => { form.removeEventListener('submit', opSubmit); wedDialoog.removeEventListener('cancel', opCancel); resolve(ja); };
    const opSubmit = (ev) => klaar(ev.submitter?.value === 'ja');
    const opCancel = () => klaar(false);
    form.addEventListener('submit', opSubmit);
    wedDialoog.addEventListener('cancel', opCancel);
    wedDialoog.showModal();
  });
  $('settings-form').wedstrijd.addEventListener('change', async (ev) => {
    const sf = $('settings-form');
    const aan = ev.target.checked;
    const n = state.teams.length;
    if (n && !(await vraagVerwijderen(n))) {
      ev.target.checked = !aan; // Annuleren: schakelaar terug, niets veranderd.
      if (!andereWijziging) dirty.delete(sf);
      ev.target.focus();
      return;
    }
    const body = { settings: { wedstrijd: aan }, ...(n ? { verwijderPatrouilles: n } : {}) };
    const r = await api(`/api/hikes/${hikeId}`, { method: 'PATCH', body });
    if (r) {
      const weg = n ? ' De patrouilles zijn verwijderd.' : '';
      say(aan ? `Wedstrijdmodus staat aan.${weg} Afstand over de weg staat nu uit.`
        : `Wedstrijdmodus staat uit.${weg} Afstand over de weg blijft uit. Wil je die weer gebruiken? Zet hem dan zelf aan.`);
    }
    // Het klikken op de schakelaar zelf maakt het formulier "dirty"; tel alleen andere velden.
    if (!andereWijziging) dirty.delete(sf);
    const wasDirty = dirty.has(sf);
    await reload(); // vult het formulier alleen opnieuw als er niets onopgeslagen was
    if (wasDirty) {
      sf.wedstrijd.checked = state.hike.settings?.wedstrijd === true;
      if (aan && r) sf.afstandOverWeg.checked = state.hike.settings?.afstandOverWeg !== false;
    }
  });
  $('bulk-form').addEventListener('input', (ev) => dirty.add(ev.currentTarget));
  $('bulk-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const body = { aantal: Number(f.aantal.value), vanNummer: Number(f.vanNummer.value) };
    const r = await api(`/api/hikes/${hikeId}/teams/bulk`, { method: 'POST', body });
    if (r) { say(`${r.teams.length} patrouilles toegevoegd`); f.aantal.value = ''; dirty.delete(f); await reload(); }
  });

  // Ronde 3 Taak 3 (G4): gewone link naar #set-wedstrijd; scrol erheen, focus op de schakelaar en laat hem kort oplichten.
  let oplichtTimer = null;
  $('naar-wedstrijd').addEventListener('click', (ev) => {
    ev.preventDefault();
    const sw = $('set-wedstrijd');
    const rij = sw.closest('.bh-schakelrij') ?? sw;
    const rustig = matchMedia('(prefers-reduced-motion: reduce)').matches;
    rij.scrollIntoView({ behavior: rustig ? 'auto' : 'smooth', block: 'center' });
    sw.focus({ preventScroll: true }); // Ronde 3 Taak 4: in een concept is de schakelaar altijd te gebruiken.
    // Met een timer weghalen: bij reduced motion is er geen animatie en dus geen animationend.
    clearTimeout(oplichtTimer);
    rij.classList.remove('bh-oplicht'); void rij.offsetWidth; rij.classList.add('bh-oplicht');
    oplichtTimer = setTimeout(() => rij.classList.remove('bh-oplicht'), 1600);
  });

  $('team-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    if (await api(`/api/hikes/${hikeId}/teams`, { method: 'POST', body: { name: f.name.value, color: f.color.value } })) {
      f.reset(); await reload();
      // G3: meteen de volgende naam kunnen typen; na het 6e team (formulier weg) naar de aanwijzing
      // over de wedstrijdmodus, of (als die er niet staat) naar de kop van Teams.
      if (!f.hidden) f.name.focus();
      else if (!$('teams-wedstrijd-hint').hidden) $('teams-wedstrijd-hint').focus();
      else $('teams-titel').focus();
    } else f.name.focus();
  });
}

/* ---- Ronde 2 Taak 1: voortgang "Kruispunten berekenen" (F21) ---- */
let computeTimer = null, computeMax = 0;
function showCompute(job) {
  const box = $('compute-voortgang');
  const busy = job?.state === 'bezig';
  computing = busy; $('btn-compute').disabled = busy;
  box.hidden = !busy;
  if (!busy) { computeMax = 0; return; }
  computeMax = Math.max(computeMax, job.procent ?? 0); // alleen oplopen
  const wachtS = job.wachtTot ? Math.max(0, Math.ceil((job.wachtTot - Date.now()) / 1000)) : 0;
  $('compute-stap').textContent = wachtS > 0 ? `Nieuwe poging over ${wachtS} s` : (job.message || 'Bezig…');
  $('compute-procent').textContent = `${computeMax}%`;
  $('compute-vul').style.width = `${computeMax}%`;
}
function followCompute(job) {
  clearInterval(computeTimer);
  let last = job;
  showCompute(job);
  let bezig = false; // ticks niet laten overlappen (dubbele melding/reload)
  const tick = async () => {
    if (bezig) return; bezig = true;
    try { await computeTick(); } finally { bezig = false; }
  };
  const computeTick = async () => {
    const j = await api(`/api/hikes/${hikeId}/checkpoints/compute`, {}, () => true);
    if (j) last = j;
    showCompute(last);
    if (last.state === 'bezig') return;
    clearInterval(computeTimer);
    if (last.state === 'klaar') { say(`${last.count} kruispunten berekend`); await reload(); }
    else if (last.state === 'mislukt') say(last.message, true);
  };
  computeTimer = setInterval(tick, 1000);
}

/* ---- Ronde 2 Taak 1c: lokale kaartdata (status en bijwerken) ---- */
let osmTimer = null, osmMax = 0;
function showOsm(st) {
  const l = st?.lokaal;
  const regels = l ? (l.regels ?? [`Lokale kaartdata: ${l.regioNaam}. ${l.tekst}`])
    : ['Geen lokale kaartdata — kaartdata komt van internet (Overpass).'];
  // na ronde 3: elke zin op een eigen regel (DOM-elementen, geen innerHTML met data)
  $('osm-status').replaceChildren(...regels.map((r) => Object.assign(document.createElement('span'), { className: 'bh-osm-regel', textContent: r })));
  const job = st?.job, busy = job?.state === 'bezig';
  $('btn-osm').disabled = busy;
  $('osm-voortgang').hidden = !busy;
  if (!busy) { osmMax = 0; return; }
  osmMax = Math.max(osmMax, job.procent ?? 0);
  $('osm-stap').textContent = job.message || 'Bezig…';
  $('osm-procent').textContent = `${osmMax}%`;
  $('osm-vul').style.width = `${osmMax}%`;
}
function followOsm() {
  clearInterval(osmTimer);
  let bezig = false; // ticks niet laten overlappen
  const timer = osmTimer = setInterval(async () => {
    if (bezig || osmTimer !== timer) return; bezig = true;
    try { await osmTick(); } finally { bezig = false; }
  }, 1000);
  const osmTick = async () => {
    const st = await api('/api/osm', {}, () => true);
    if (!st) return;
    showOsm(st);
    if (st.job?.state === 'bezig') return;
    clearInterval(osmTimer);
    if (st.job?.state === 'klaar') say(st.job.message);
    else if (st.job?.state === 'mislukt') say(st.job.message, true);
  };
}
async function loadOsm() {
  const st = await api('/api/osm', {}, () => true);
  if (!st) { $('osm-status').textContent = 'De status van de kaartdata is nu niet te zien.'; return; }
  showOsm(st);
  if (st.job?.state === 'bezig') followOsm();
}
$('btn-osm').addEventListener('click', async () => {
  if (!confirm('De nieuwste kaartdata downloaden en verwerken? Dit duurt een paar minuten.')) return;
  const r = await api('/api/osm/bijwerken', { method: 'POST' });
  if (!r) return;
  showOsm({ lokaal: null, ...(await api('/api/osm', {}, () => true)), job: r.job });
  followOsm();
});

decorate();

if (hikeId) {
  $('list-view').hidden = true; $('detail-view').hidden = false;
  wireDetail();
  wireQr();
  if (await reload() && state) loadAccuracy(); // state blijft leeg bij doorsturen naar het archief
} else {
  showList();
}
