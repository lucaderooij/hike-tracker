import { apiFetch, connectSocket, getToken } from '../shared/api.js';
import { TEAM_COLORS } from '../shared/colors.js';
import { startSending } from '../shared/geoSender.js';
import { createMap } from './map.js';

const COLOR_NAMES = { rood: 'Rood', geel: 'Geel', blauw: 'Blauw', groen: 'Groen' };
const RECHECK_MS = 30000;

/**
 * Kleine event-hub zodat een paneelmodule (Task 21) kan meeluisteren:
 *   hub.on('live', (state) => …)      volledige toestand na (her)laden van /live
 *   hub.on('location' | 'progress' | 'clock' | 'totals' | 'alert' | 'alertDismissed' | 'hike', (msg, state) => …)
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

function backToLogin(msg) {
  try { if (msg) sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.href = '/';
}

if (!getToken()) backToLogin('Log in als leiding.');

const mapApi = createMap($('map'));
hub.map = mapApi;
let filter = null;
let loadSeq = 0;
let recheckTimer = null;

function renderFilters(teams) {
  const box = $('filters');
  box.replaceChildren();
  const colors = ['rood', 'geel', 'blauw', 'groen'].filter((c) => teams.some((t) => t.color === c));
  if (filter && !colors.includes(filter)) filter = null;
  const mk = (label, color) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    const on = (filter ?? null) === color;
    b.setAttribute('aria-pressed', String(on));
    if (color) b.style.borderColor = TEAM_COLORS[color];
    if (on) b.style.background = color ? TEAM_COLORS[color] : '#1f4d3a';
    b.addEventListener('click', () => { filter = color; mapApi.setTeamFilter(color); renderFilters(teams); });
    return b;
  };
  box.append(mk('Alle', null), ...colors.map((c) => mk(COLOR_NAMES[c], c)));
  mapApi.setTeamFilter(filter);
}

function showNoHike(on) {
  $('no-hike').hidden = !on;
  $('filters').hidden = on;
  if (on) $('hike-name').textContent = 'Leiding';
  clearInterval(recheckTimer); recheckTimer = null;
  if (on) recheckTimer = setInterval(load, RECHECK_MS);
}

async function load() {
  const seq = ++loadSeq;
  try {
    const hikes = await apiFetch('/api/hikes');
    const active = (hikes ?? []).find((h) => h.status === 'active');
    if (seq !== loadSeq) return;
    if (!active) { hub.state = null; mapApi.reset(); mapApi.setCheckpoints([]); mapApi.setRoute([]); showNoHike(true); return; }
    const [live, tracks] = await Promise.all([
      apiFetch(`/api/hikes/${active.id}/live`),
      apiFetch(`/api/hikes/${active.id}/tracks`).catch(() => ({ teams: [] })),
    ]);
    if (seq !== loadSeq) return;
    showNoHike(false);
    $('hike-name').textContent = live.hike.name;
    document.title = `Leiding - ${live.hike.name}`;
    hub.state = { hike: live.hike, checkpoints: live.checkpoints, teams: new Map(live.teams.map((t) => [t.id, t])), leiding: live.leiding, openAlerts: live.openAlerts };
    mapApi.reset();
    mapApi.setRoute(live.hike.route ?? []);
    mapApi.setCheckpoints(live.checkpoints);
    for (const t of live.teams) mapApi.updateTeam(t);
    for (const tr of tracks.teams ?? []) mapApi.seedTrail(tr.id, tr.fixes);
    for (const l of live.leiding) mapApi.updateLeidingPosition(l.name, l.lastFix);
    renderFilters(live.teams);
    hub.emit('live', hub.state);
  } catch (e) {
    if (e.status === 401) return backToLogin('Je sessie is verlopen. Log opnieuw in.');
    if (e.status === 403) return backToLogin('Alleen leiding heeft toegang tot deze pagina.');
    console.error(e);
    $('hike-name').textContent = 'Laden mislukt, opnieuw proberen…';
    setTimeout(load, 5000);
  }
}

// ---- Live updates via socket ----
const socket = connectSocket();
let firstConnect = true;
socket.on('connect', () => { if (firstConnect) { firstConnect = false; return; } load(); });
socket.on('connect_error', (err) => { if (/auth|token|401/i.test(err?.message ?? '')) backToLogin('Log opnieuw in.'); });

socket.on('location', (loc) => {
  const st = hub.state;
  if (!st) { load(); return; }
  if (loc.kind === 'team') {
    let team = st.teams.get(loc.id);
    if (!team) { load(); return; }
    team.lastFix = { lat: loc.lat, lon: loc.lon, accuracy: loc.accuracy, ts: loc.ts };
    mapApi.updateTeamPosition(loc.id, team.lastFix);
  } else if (loc.kind === 'leiding') {
    mapApi.updateLeidingPosition(loc.name, { lat: loc.lat, lon: loc.lon, accuracy: loc.accuracy, ts: loc.ts });
  }
  hub.emit('location', loc);
});
socket.on('progress', (p) => {
  const team = hub.state?.teams.get(p.teamId);
  if (team) { team.statuses = p.statuses; team.lastHitAt = p.lastHitAt; }
  mapApi.setStatuses(p.teamId, p.statuses);
  hub.emit('progress', p);
});
socket.on('clock', (c) => {
  const team = hub.state?.teams.get(c.teamId);
  if (team) team.clock = c.clock;
  hub.emit('clock', c);
});
socket.on('hike', (h) => { hub.emit('hike', h); load(); });
for (const evt of ['totals', 'alert', 'alertDismissed']) socket.on(evt, (msg) => hub.emit(evt, msg));

// ---- Eigen locatie delen ----
let sender = null;
$('share-loc').addEventListener('change', (e) => {
  const status = $('share-status');
  if (e.target.checked) {
    status.textContent = 'GPS zoeken…';
    sender = startSending({
      onStatus: (s) => {
        if (s.authRequired) { status.textContent = 'Opnieuw inloggen'; return; }
        if (s.error) status.textContent = s.error;
        else if (s.lastSentAt) status.textContent = `Gedeeld${s.lastAccuracy != null ? ` (±${Math.round(s.lastAccuracy)} m)` : ''}`;
      },
    });
  } else {
    sender?.stop(); sender = null; status.textContent = '';
  }
});

load();
