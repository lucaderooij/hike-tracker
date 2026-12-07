import { apiFetch, connectSocket, getToken } from '../shared/api.js';
import { TEAM_COLORS, TEAM_ON, TEAM_NAME, KLEUR_VOLGORDE } from '../shared/colors.js';
import { startSending, identityOf } from '../shared/geoSender.js';
import { decorate } from '../shared/ui.js';
import { toonMelding, maakHerhaalFilter } from '../shared/melding.js';
import { maakPostHerlaad, pasPostVeldenToe, moetPostHerladen } from './postHerlaad.js';
import { startTelefoonCheck, meldingTeksten, bouwChecklist, telefoonOntvangen } from '../shared/telefoonCheck.js';
import { maakMenu } from '../shared/menu.js';
import { promptContactIfMissing } from '../shared/contact.js';
import { createMap } from './map.js';
import { createPanel, POWERUP_NAMEN } from './panel.js';
import { createChat } from './chat.js';
import { createPostscherm } from './postscherm.js';
import { isWedstrijd, pastBijNummer, weergaveNaam } from '../shared/stand.js';

const RECHECK_MS = 30000;

/**
 * Kleine event-hub zodat een paneelmodule (Task 21) kan meeluisteren:
 *   hub.on('live', (state) => …)      volledige toestand na (her)laden van /live
 *   hub.on('location' | 'progress' | 'clock' | 'totals' | 'distance' | 'alert' | 'alertDismissed' | 'hike', (msg, state) => …)
 *   hub.state = { hike, checkpoints, teams: Map(id -> team), leiding, openAlerts }
 */
export const hub = {
  state: null,
  handlers: new Map(),
  on(evt, fn) { (this.handlers.get(evt) ?? this.handlers.set(evt, []).get(evt)).push(fn); return () => this.off(evt, fn); },
  off(evt, fn) { const l = this.handlers.get(evt); if (l) l.splice(l.indexOf(fn) >>> 0, 1); },
  emit(evt, msg) {
    for (const fn of this.handlers.get(evt) ?? []) { try { fn(msg, this.state); } catch (e) { console.error(e); } }
  },
};
globalThis.htLeiding = hub;

const $ = (id) => document.getElementById(id);

let leaving = false;
function backToLogin(msg) {
  leaving = true;
  try { if (msg) sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.href = '/';
}

function backToLoginAndHalt(msg) { backToLogin(msg); throw new Error('Niet ingelogd'); }
if (!getToken()) backToLoginAndHalt('Log in als leiding.');

decorate();
maakMenu(document.querySelector('.leiding-bar'), { actief: 'live', schakelaars: [...$('menu-schakelaars').children] });
// Oude sessie zonder naam/telefoon: kort aanvulformulier bovenop het scherm (Uitbreiding Taak 8).
promptContactIfMissing($('contact-prompt'));
const mapApi = createMap($('map'));
mapApi.setEigenNaam(identityOf(getToken())?.replace(/^leiding:/, ''));
hub.map = mapApi;
let filter = null;

// ---- Paneel (Task 21) ----
mapApi.setOverrideHandler(async (teamId, seq, status) => {
  try { await apiFetch(`/api/teams/${teamId}/checkpoints/${seq}`, { method: 'PUT', body: { status } }); }
  catch (e) { toonMelding({ tekst: e.message, soort: 'fout' }); }
});
createPanel({
  teams: $('teams-section'), alerts: $('alerts-section'), soundBtn: $('sound-btn'),
  onAlertCount: (n) => { const b = $('alert-count'); b.hidden = !n; b.textContent = String(n); },
  // Ronde 2 Taak 16: tik op een nummer in de Teams-tab → kaart-tab en naar die patrouille.
  onJump: (teamId) => focusTeamId(teamId),
}, hub, apiFetch);
const mainEl = $('leiding-main');
// Ronde 2 Taak 13: tabblad Chat (op brede schermen staat de chat altijd in het paneel).
const breed = matchMedia('(min-width: 900px)');
const chat = createChat({
  section: $('chat-section'),
  isZichtbaar: () => breed.matches || mainEl.dataset.view === 'chat',
  onOngelezen: (n) => { const b = $('chat-count'); b.hidden = !n; b.textContent = String(n); },
}, hub, apiFetch);
for (const b of document.querySelectorAll('#view-tabs [data-view]')) {
  b.addEventListener('click', () => {
    mainEl.dataset.view = b.dataset.view;
    if (b.dataset.view === 'chat') chat.geopend();
    for (const x of document.querySelectorAll('#view-tabs [data-view]')) x.setAttribute('aria-selected', String(x === b));
    setTimeout(() => mapApi.map.invalidateSize(), 0);
  });
}
matchMedia('(min-width: 900px)').addEventListener('change', () => setTimeout(() => mapApi.map.invalidateSize(), 0));
let recheckTimer = null;

function renderFilters(teams) {
  const box = $('filters');
  if (isWedstrijd(hub.state?.hike)) { renderZoek(box, teams); return; }
  box.replaceChildren(); delete box.dataset.zoek;
  const colors = KLEUR_VOLGORDE.filter((c) => teams.some((t) => t.color === c));
  if (filter && !colors.includes(filter)) filter = null;
  const mk = (label, color) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.className = 'ht-chip filter-chip';
    if (color) { b.classList.add('filter-chip--team', `c-${color}`); b.style.setProperty('--team', TEAM_COLORS[color]); b.style.setProperty('--team-on', TEAM_ON[color]); }
    const on = (filter ?? null) === color;
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', (e) => { filter = color; mapApi.setTeamFilter(color); renderFilters(teams); focusChip(color, e.detail === 0); });
    return b;
  };
  box.append(mk('Alle', null), ...colors.map((c) => mk(TEAM_NAME[c], c)));
  mapApi.setTeamFilter(filter);
}

/**
 * Ronde 2 Taak 16 (wedstrijdmodus): i.p.v. kleurchips een zoekveld op nummer + "Alle". Zoeken springt naar de patrouille
 * (exact nummer, anders het eerste nummer dat ermee begint). Het veld blijft staan bij elke herlaad (geen focusverlies).
 */
function renderZoek(box, teams) {
  mapApi.setTeamFilter(null);
  if (box.dataset.zoek) return;
  box.dataset.zoek = '1';
  const alle = document.createElement('button');
  alle.type = 'button'; alle.className = 'ht-chip filter-chip'; alle.textContent = 'Alle';
  alle.addEventListener('click', () => focusTeamId(null));
  const form = document.createElement('form'); form.className = 'filter-zoek'; form.setAttribute('role', 'search');
  const input = document.createElement('input');
  input.type = 'search'; input.inputMode = 'numeric'; input.id = 'kaart-zoek'; input.placeholder = 'Zoek nummer'; input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Zoek nummer');
  const go = document.createElement('button'); go.type = 'submit'; go.className = 'ht-btn ht-btn--secundair ht-btn--klein'; go.textContent = 'Toon';
  form.append(input, go);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    const lijst = [...(hub.state?.teams.values() ?? [])];
    const t = lijst.find((x) => x.name === q) ?? lijst.filter((x) => pastBijNummer(x.name, q)).sort((a, b) => Number(a.name) - Number(b.name))[0];
    if (!t) { notice(`Geen patrouille met nummer ${q}`); return; }
    input.blur();
    focusTeamId(t.id);
  });
  box.replaceChildren(alle, form);
}

/** Kaart naar een team (id), of naar de hele route (null); eerst naar de kaart-tab op een smal scherm. */
function focusTeamId(teamId, keyboard = false) {
  if (teamId == null) { mapApi.fitRoute(); return; }
  const team = hub.state?.teams.get(teamId);
  if (!team) return;
  const naam = isWedstrijd(hub.state?.hike) ? `patrouille ${team.name}` : team.name;
  const go = () => { if (!mapApi.focusTeam(team.id, { keyboard })) notice(`Nog geen locatie van ${naam}`); };
  if (mainEl.dataset.view && mainEl.dataset.view !== 'map') { document.querySelector('#view-tabs [data-view="map"]')?.click(); setTimeout(go, 0); }
  else go();
}

/** Uitbreiding Taak 10: chip aantikken → kaart naar dat team (of "Alle" → hele route). */
function focusChip(color, keyboard = false) {
  if (!color) { mapApi.fitRoute(); return; }
  const team = [...(hub.state?.teams.values() ?? [])].find((t) => t.color === color);
  if (!team) return;
  const go = () => { if (!mapApi.focusTeam(team.id, { keyboard })) notice(`Nog geen locatie van ${weergaveNaam(team, hub.state?.hike)}`); };
  // Smal scherm met Teams/Meldingen open: eerst naar de kaartweergave, daarna (na invalidateSize) vliegen.
  if (mainEl.dataset.view && mainEl.dataset.view !== 'map') { document.querySelector('#view-tabs [data-view="map"]')?.click(); setTimeout(go, 0); }
  else go();
}

// ---- Uitbreiding Taak 10b: route op deze kaart (leiding → team), elke 15 s herberekend ----
const NAV_REFRESH_MS = 15000;
const OWN_FIX_MAX_AGE_MS = 60000;
let nav = null; // { teamId, hikeId, timer, busy }

/** Eigen positie: laatste gedeelde fix (≤ 60 s oud) als "Deel mijn locatie" aan staat, anders nu opvragen. */
function ownPosition() {
  const last = sender?.status().lastPosition;
  if (last && Date.now() - last.ts <= OWN_FIX_MAX_AGE_MS) return Promise.resolve(last);
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Locatie niet beschikbaar op dit apparaat')); return; }
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Locatietoegang geweigerd' : 'Eigen locatie niet gevonden')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}
const VOLG_MELDING = 'Zet Deel mijn locatie aan om te volgen';
/** Ronde 2 Taak 6: eigen GPS-watch voor volgen, alleen als "Deel mijn locatie" uit staat (zie DECISIONS.md). */
let volgWatch = null;
let locatieGeweigerd = false; // bekende weigering: geen kansloze watch meer starten tot de schakelaar weer aan gaat
/** "Zet Deel mijn locatie aan…" maximaal één keer per navigatie. */
function volgMelding() {
  if (!nav || nav.volgGemeld) return;
  nav.volgGemeld = true; notice(VOLG_MELDING);
}
function stopVolgWatch() {
  if (volgWatch != null) navigator.geolocation?.clearWatch(volgWatch);
  volgWatch = null;
}
function startVolgWatch() {
  stopVolgWatch();
  if (sender || locatieGeweigerd || !navigator.geolocation) return; // de deel-zender levert de posities al
  volgWatch = navigator.geolocation.watchPosition(
    (p) => {
      locatieGeweigerd = false; mapApi.volgPositie({ lat: p.coords.latitude, lon: p.coords.longitude });
      telCheck?.bijUpdate({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, ts: p.timestamp || Date.now() });
    },
    (e) => { if (e.code === 1) { locatieGeweigerd = true; stopVolgWatch(); mapApi.stopVolgen(); volgMelding(); } },
    { enableHighAccuracy: true, maximumAge: 0 });
}
function stopNavigation() {
  if (!nav) return;
  clearInterval(nav.timer); nav = null;
  stopVolgWatch();
  telefoonBijwerken();
  mapApi.clearNavigation(); // stopt ook het volgen
}
async function navigateTo(teamId, first) {
  const me = nav;
  if (me.busy) return; // vorige aanvraag loopt nog: deze tik overslaan (oud antwoord mag geen nieuwer overschrijven)
  me.busy = true;
  try {
    const from = await ownPosition();
    locatieGeweigerd = false; // gelukte positie = toestemming is er (weer)
    const r = await apiFetch(`/api/hikes/${me.hikeId}/navigate?from=${from.lat.toFixed(6)},${from.lon.toFixed(6)}&teamId=${teamId}`);
    if (nav !== me) return; // intussen gestopt of ander team
    const team = hub.state?.teams.get(teamId);
    if (first) { mapApi.startVolgen({ zoom: 17, pos: from }); startVolgWatch(); }
    mapApi.showNavigation({ ...r, label: team ? weergaveNaam(team, hub.state?.hike) : undefined, from, teamPos: team?.lastFix }, { fit: first, onStop: stopNavigation });
  } catch (e) {
    if (nav !== me) return;
    if (e.message === 'Locatietoegang geweigerd') { locatieGeweigerd = true; volgMelding(); } else notice(e.message || 'Route berekenen mislukt');
    if (first) stopNavigation(); // eerste poging mislukt: pop-up met Google Maps-knop blijft open
  } finally { me.busy = false; }
}
function startNavigation(teamId) {
  const hikeId = hub.state?.hike.id;
  if (!hikeId) return;
  stopNavigation();
  nav = { teamId, hikeId, timer: setInterval(() => navigateTo(teamId, false), NAV_REFRESH_MS) };
  telefoonBijwerken();
  navigateTo(teamId, true);
}
mapApi.setNavigateHandler(startNavigation);

/** Korte melding bovenaan; vervangt de vorige notitie (Taak 2: kruisje + gekozen duur). */
let lastNotice = null;
function notice(text) {
  lastNotice?.sluit();
  lastNotice = toonMelding({ tekst: text, soort: 'info' });
}

function showNoHike(on) {
  $('no-hike').hidden = !on;
  $('filters').hidden = on;
  $('panel').hidden = on; $('view-tabs').hidden = on;
  if (on) $('hike-name').textContent = 'Leiding';
  if (on && !recheckTimer) recheckTimer = setInterval(load, RECHECK_MS);
  if (!on) { clearInterval(recheckTimer); recheckTimer = null; }
}

/**
 * Single-flight: hooguit één load tegelijk. Een verzoek tijdens een lopende load
 * zet reloadQueued; daarna volgt precies één nieuwe load. Eén retry-timer bij fouten.
 */
let loading = false;
let reloadQueued = false;
let retryTimer = null;

function load() {
  if (leaving) return;
  if (loading) { reloadQueued = true; return; }
  clearTimeout(retryTimer); retryTimer = null;
  loading = true;
  doLoad().finally(() => {
    loading = false;
    if (reloadQueued && !leaving) { reloadQueued = false; load(); }
  });
}

let lastHikeId = null;
let pending = []; // [evt, msg] ontvangen tijdens een load

/** Werkt hub.state bij voor progress/clock/totals/distance; true als het team bekend is. */
function applyEvent(evt, m) {
  const team = hub.state?.teams.get(m.teamId);
  if (!team) return false;
  if (evt === 'progress') { team.statuses = m.statuses; team.bronnen = m.bronnen; team.lastHitAt = m.lastHitAt; team.wachtOpPost = m.wachtOpPost ?? null; }
  else if (evt === 'clock') team.clock = m.clock;
  else if (evt === 'totals') { team.corrections = m.corrections; team.totalMs = m.totalMs; }
  else if (evt === 'distance') { team.distanceM = m.distanceM; team.distanceSource = m.distanceSource; }
  return true;
}
/** Meldingen die tijdens een load binnenkwamen in de nieuwe snapshot verwerken. */
function applyAlertEvent(evt, m) {
  const st = hub.state; if (!st) return;
  if (evt === 'alert') { if (!st.openAlerts.some((a) => a.id === m.id)) st.openAlerts.push(m); }
  else st.openAlerts = st.openAlerts.filter((a) => a.id !== m.id);
}
function onTeamEvent(evt, m) {
  if (loading) pending.push([evt, m]);
  applyEvent(evt, m);
  if (evt === 'progress') mapApi.setStatuses(m.teamId, m.statuses, m.bronnen);
  hub.emit(evt, m);
}

async function doLoad() {
  pending = [];
  try {
    const hikes = await apiFetch('/api/hikes');
    const active = (hikes ?? []).find((h) => h.status === 'active');
    if (nav && nav.hikeId !== active?.id) stopNavigation(); // andere of geen actieve hike
    if (!active) { hub.state = null; lastHikeId = null; mapApi.reset({ refit: true }); mapApi.setCheckpoints([]); mapApi.setRoute([]); showNoHike(true); hub.emit('live', null); return; }
    const [live, tracks] = await Promise.all([
      apiFetch(`/api/hikes/${active.id}/live`),
      apiFetch(`/api/hikes/${active.id}/tracks`).catch(() => ({ teams: [] })),
    ]);
    showNoHike(false);
    $('hike-name').textContent = live.hike.name;
    document.title = `Leiding - ${live.hike.name}`;
    const nu = Date.now(); // Ronde 4 Taak 2: telefoonstand met lokale vervaltijd
    for (const t of live.teams) t.telefoon = telefoonOntvangen(t.telefoon, nu);
    hub.state = { hike: live.hike, checkpoints: live.checkpoints, teams: new Map(live.teams.map((t) => [t.id, t])), leiding: live.leiding, openAlerts: live.openAlerts, canUndoStop: live.canUndoStop };
    // Events die tijdens het laden binnenkwamen zijn nieuwer dan de snapshot: opnieuw toepassen.
    for (const [evt, msg] of pending) (evt === 'alert' || evt === 'alertDismissed' ? applyAlertEvent : applyEvent)(evt, msg);
    pending = [];
    mapApi.reset({ refit: live.hike.id !== lastHikeId });
    mapApi.setWedstrijd(isWedstrijd(live.hike)); // Taak 16: vóór de opbouw van stippen en checkpoints
    lastHikeId = live.hike.id;
    mapApi.batch(() => {
      mapApi.setRoute(live.hike.route ?? []);
      mapApi.setCheckpoints(live.checkpoints);
      for (const t of live.teams) mapApi.updateTeam(t);
      for (const tr of tracks.teams ?? []) mapApi.seedTrail(tr.id, tr.fixes);
      for (const l of live.leiding) mapApi.updateLeidingPosition(l.name, l.lastFix, l.phone ?? null, telefoonOntvangen(l.telefoon, nu));
    });
    renderFilters(live.teams);
    hub.emit('live', hub.state);
  } catch (e) {
    if (e.status === 401) return backToLogin('Je sessie is verlopen. Log opnieuw in.');
    if (e.status === 403) return backToLogin('Alleen leiding heeft toegang tot deze pagina.');
    console.error(e);
    $('hike-name').textContent = 'Laden mislukt, opnieuw proberen…';
    if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = null; load(); }, 5000);
  }
}

// ---- Live updates via socket ----
const socket = connectSocket();
let firstConnect = true;
socket.on('connect', () => { if (firstConnect) { firstConnect = false; return; } load(); });
socket.on('connect_error', (err) => { if (/niet ingelogd|auth|token|401/i.test(err?.message ?? '')) backToLogin('Log opnieuw in.'); });

socket.on('location', (loc) => {
  const st = hub.state;
  if (loading) return; // na de load is de toestand toch actueel
  if (!st) { load(); return; }
  if (loc.kind === 'team') {
    let team = st.teams.get(loc.id);
    if (!team) { load(); return; } // onbekend team: single-flight herladen
    team.lastFix = { lat: loc.lat, lon: loc.lon, accuracy: loc.accuracy, ts: loc.ts };
    if ('telefoon' in loc) team.telefoon = telefoonOntvangen(loc.telefoon);
    mapApi.updateTeamPosition(loc.id, team.lastFix);
  } else if (loc.kind === 'leiding') {
    mapApi.updateLeidingPosition(loc.name, { lat: loc.lat, lon: loc.lon, accuracy: loc.accuracy, ts: loc.ts }, loc.phone,
      'telefoon' in loc ? telefoonOntvangen(loc.telefoon) : undefined);
  }
  hub.emit('location', loc);
});
for (const evt of ['progress', 'clock', 'totals', 'distance']) socket.on(evt, (m) => onTeamEvent(evt, m));
// Nieuwe login van een patrouillelid of leiding: contactgegevens in de pop-up bijwerken (Uitbreiding Taak 9).
socket.on('contact', (m) => {
  if (m.kind === 'team') { const t = hub.state?.teams.get(m.teamId); if (t) t.contacts = m.contacts; mapApi.setContacts('team', m.teamId, m.contacts); }
  else mapApi.setContacts('leiding', m.name, m.contacts);
  hub.emit('contact', m);
});
// Ronde 2 Taak 13: chatbericht (alleen wat voor mij is of van mij komt; de server kiest de rooms).
socket.on('bericht', (m) => hub.emit('bericht', m));
// Ronde 2 Taak 12: patrouille kocht een power-up → melding + lijst bij het team (straftijd komt via 'totals').
socket.on('powerup', (m) => {
  const t = hub.state?.teams.get(m.teamId);
  if (!t) { if (!loading) load(); return; }
  const naam = POWERUP_NAMEN[m.soort] ?? m.soort;
  t.powerups = [...(t.powerups ?? []), { soort: m.soort, naam, strafMin: m.strafMin, at: m.at }];
  // Ronde 3 Taak 8 (L7): in de wedstrijdmodus geen pop-up; de aankoop staat bij de patrouille.
  if (!isWedstrijd(hub.state?.hike)) toonMelding({ tekst: `${weergaveNaam(t, hub.state?.hike)} kocht '${naam}' (${m.strafMin ? `+${m.strafMin} min` : 'gratis'})`, soort: 'info' });
  hub.emit('powerup', m);
});
socket.on('hike', (h) => { hub.emit('hike', h); load(); });
// Ronde 5 Taak 3 (I3): scan met een melding → paneel haalt de open scanmeldingen op.
socket.on('scan', (m) => hub.emit('scan', m));

// ---- Ronde 5 Taak 3 (P4): menu "Finish-code tonen" (alleen als de wisselende finish-code aan staat) ----
const fcKnop = $('finishcode-btn');
let fcTimer = null, fcTik = null, fcGeldigTot = 0, fcOpener = null;
const wisselAan = () => { const q = hub.state?.hike?.settings?.qr; return !!(q?.aan && q?.wisselCode?.aan); };
function fcKnopBijwerken() { fcKnop.hidden = !wisselAan(); if (fcKnop.hidden && !$('finishcode').hidden) sluitFinishCode(); }
async function laadFinishCode() {
  clearTimeout(fcTimer);
  const id = hub.state?.hike?.id;
  if (!id || $('finishcode').hidden) return;
  try {
    const r = await apiFetch(`/api/hikes/${id}/qr/wissel`);
    const svg = new DOMParser().parseFromString(r.svg, 'image/svg+xml').documentElement;
    if (svg.nodeName === 'svg') {
      svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Finish-code');
      $('finishcode-qr').replaceChildren(document.importNode(svg, true));
    }
    fcGeldigTot = r.geldigTot;
  } catch (e) {
    $('finishcode-qr').replaceChildren(Object.assign(document.createElement('p'), { textContent: e.message || 'Laden mislukt' }));
    fcGeldigTot = 0;
  }
  // Elke 30 s (en net na het einde van het tijdvak) een nieuwe code.
  fcTimer = setTimeout(laadFinishCode, Math.max(1000, Math.min(30_000, fcGeldigTot - Date.now() + 300)));
  tikFinishCode();
}
function tikFinishCode() {
  const s = Math.max(0, Math.ceil((fcGeldigTot - Date.now()) / 1000));
  $('finishcode-tijd').textContent = fcGeldigTot ? `Nog ${s} s geldig` : '';
}
function openFinishCode() {
  fcOpener = document.activeElement;
  document.querySelector('.ht-menu')?.removeAttribute('open');
  $('finishcode').hidden = false;
  $('finishcode-qr').replaceChildren();
  $('finishcode-dicht').focus();
  laadFinishCode();
  fcTik = setInterval(tikFinishCode, 1000);
}
function sluitFinishCode() {
  $('finishcode').hidden = true;
  clearTimeout(fcTimer); clearInterval(fcTik);
  if (fcOpener?.isConnected) fcOpener.focus();
}
fcKnop.addEventListener('click', openFinishCode);
$('finishcode-dicht').addEventListener('click', sluitFinishCode);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('finishcode').hidden) sluitFinishCode(); });
hub.on('live', fcKnopBijwerken);
fcKnopBijwerken();
// ---- Ronde 6 Taak 7 (J12, J16): postscherm en lijst met posten ----
const postscherm = createPostscherm({ root: $('postscherm'), titel: $('postscherm-titel'), info: $('postscherm-info'),
  lijst: $('postscherm-lijst'), log: $('postscherm-log'), sluit: $('postscherm-dicht') }, { api: apiFetch, hub });
const postNaam = (c) => c.postInstellingen?.naam || `Post ${c.seq + 1}`;
function renderPosten() {
  const sec = $('posten-section');
  const posten = (hub.state?.checkpoints ?? []).filter((c) => c.post);
  sec.hidden = !posten.length;
  const kop = Object.assign(document.createElement('h2'), { className: 'panel-posten__kop', textContent: 'Posten' });
  sec.replaceChildren(kop, ...posten.map((c) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ht-btn ht-btn--secundair panel-posten__knop',
      textContent: `Postscherm ${postNaam(c)}` });
    b.addEventListener('click', () => openPost(c.id));
    return b;
  }));
}
function openPost(id) { postscherm.open(id); history.replaceState(null, '', `#post=${id}`); $('postscherm-dicht').focus(); }
$('postscherm-dicht').addEventListener('click', () => { if (location.hash.startsWith('#post=')) history.replaceState(null, '', location.pathname); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && postscherm.isOpen()) $('postscherm-dicht').click(); });
let postUitHash = /^#post=(\d+)$/.exec(location.hash)?.[1] ?? null;
hub.on('live', () => {
  renderPosten();
  if (postUitHash && hub.state) { openPost(postUitHash); postUitHash = null; }
});
// Fixronde 1 (Q4): na een aan-/afmelding of pauze /live opnieuw (gedrosseld) voor postHier en postPauzeMs op kaart en klassement.
// Eindreview I2: alleen /live en alleen de postvelden bijwerken (zie postHerlaad.js).
const postHerlaad = maakPostHerlaad({
  haalLive: () => (hub.state ? apiFetch(`/api/hikes/${hub.state.hike.id}/live`) : null),
  pasToe: (live) => {
    if (!hub.state || live.hike?.id !== hub.state.hike.id) return;
    const anders = pasPostVeldenToe(hub.state.teams, live.teams);
    for (const t of anders) mapApi.updateTeam(t);
    if (anders.length) hub.emit('postStand', anders.map((t) => t.id));
  },
});
socket.on('postBezoek', (m) => { hub.emit('postBezoek', m); postHerlaad.later(); });
socket.on('postPauze', (m) => {
  const t = hub.state?.teams.get(m.teamId);
  if (t && m.status === 'aan') t.postPauze = { checkpointId: m.checkpointId, postNaam: m.postNaam, postLabel: m.postLabel, sinds: m.at, eindigtOm: m.eindigtOm };
  else if (t && m.status === 'uit') t.postPauze = null;
  hub.emit('postPauze', m);
  if (moetPostHerladen('postPauze', m)) postHerlaad.later();
});

for (const evt of ['alert', 'alertDismissed']) socket.on(evt, (msg) => { if (loading) pending.push([evt, msg]); else applyAlertEvent(evt, msg); hub.emit(evt, msg); });

// ---- Eigen locatie delen ----
// De schakelaar is de enige bron: toestand in localStorage, na herladen bij "aan" opnieuw starten (zie DECISIONS.md).
const SHARE_KEY = 'ht-deel-locatie';
let sender = null;
let lastVolgFix = null;

// ---- Ronde 4 Taak 2 (H12): telefooncheck voor leiding ----
// Alleen meten en melden zolang "Deel mijn locatie" aan staat of de eigen GPS gebruikt wordt (route/volgen).
let telCheck = null;
const telMeldingen = new Map(); // sleutel -> handle
const telHerhaal = maakHerhaalFilter();
function telMeld(sleutel, tekst) {
  if (!telHerhaal.moetTonen(sleutel, tekst)) { if (!tekst) { telMeldingen.get(sleutel)?.sluit(); telMeldingen.delete(sleutel); } return; }
  telMeldingen.get(sleutel)?.sluit();
  telMeldingen.set(sleutel, toonMelding({ tekst, soort: 'info' }));
}
function toonTelefoon(stand) {
  const t = meldingTeksten(stand ?? {});
  telMeld('batterij', t.batterij); telMeld('energie', t.energie); telMeld('traag', t.traag);
}
function telefoonBijwerken() {
  const nodig = !!sender || !!nav;
  if (nodig && !telCheck) { telCheck = startTelefoonCheck({ onWijziging: toonTelefoon }); window.__telefoonCheck = telCheck; }
  else if (!nodig && telCheck) { telCheck.stop(); telCheck = null; window.__telefoonCheck = null; toonTelefoon(null); }
}
let checklistEl = null;
function toonChecklist(aan) {
  checklistEl?.remove(); checklistEl = null;
  if (!aan) return;
  checklistEl = bouwChecklist({ onDicht: () => { checklistEl = null; } });
  checklistEl.classList.add('telefoon-checklist--zwevend');
  document.body.append(checklistEl);
}
function saveShare(on) { try { localStorage.setItem(SHARE_KEY, on ? 'aan' : 'uit'); } catch { /* privemodus */ } }
function setSharing(on) {
  const box = $('share-loc'), status = $('share-status');
  box.checked = on; saveShare(on);
  sender?.stop(); sender = null;
  if (!on) { status.textContent = ''; toonChecklist(false); if (nav && mapApi.volgStatus() !== 'uit') startVolgWatch(); telefoonBijwerken(); return; }
  status.textContent = 'GPS zoeken…';
  const me = startSending({
    telefoon: () => telCheck?.stand(),
    onStatus: (s) => {
      if (sender !== me) return; // late melding van een gestopte zender
      if (s.permissionDenied) { denied(); return; }
      if (s.lastPosition && s.lastPosition !== lastVolgFix) {
        lastVolgFix = s.lastPosition; locatieGeweigerd = false; mapApi.volgPositie(s.lastPosition); telCheck?.bijUpdate(s.lastPosition);
      }
      if (s.authRequired) { status.textContent = 'Opnieuw inloggen'; return; }
      if (s.error) status.textContent = s.error;
      else if (s.lastSentAt) status.textContent = `Gedeeld${s.lastAccuracy != null ? ` (±${Math.round(s.lastAccuracy)} m)` : ''}`;
    },
  });
  sender = me;
  telefoonBijwerken();
  if (nav && mapApi.volgStatus() !== 'uit') startVolgWatch(); // deel-zender neemt de eigen watch over
}
function denied() {
  locatieGeweigerd = true;
  if (nav) { nav.volgGemeld = true; mapApi.pauzeerVolgen(); } // één melding; volgen eerlijk gepauzeerd (stip blijft op laatste plek)
  setSharing(false); $('share-status').textContent = 'Locatietoegang geweigerd';
  toonMelding({ tekst: 'Locatietoegang geweigerd. Zet locatie aan in de instellingen van je browser.', soort: 'fout' });
}
// Toestemming ingetrokken terwijl de pagina open is (alleen waar de Permissions API bestaat).
navigator.permissions?.query?.({ name: 'geolocation' }).then((p) => {
  p.addEventListener('change', () => { if (p.state === 'denied' && sender) denied(); });
}).catch(() => {});
$('share-loc').addEventListener('change', (e) => {
  if (e.target.checked) locatieGeweigerd = false;
  setSharing(e.target.checked);
  if (e.target.checked) toonChecklist(true); // H12: korte checklist bij het aanzetten (niet bij herstel na herladen)
});
setSharing((() => { try { return localStorage.getItem(SHARE_KEY) === 'aan'; } catch { return false; } })());

load();
