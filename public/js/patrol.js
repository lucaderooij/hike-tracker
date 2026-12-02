import { apiFetch, getToken, setToken, connectSocket } from './shared/api.js';
import { formatDuration, formatAgo, formatTime } from './shared/format.js';
import { TEAM_COLORS } from './shared/colors.js';
import { keepAwake } from './shared/wakeLock.js';
import { startSending } from './shared/geoSender.js';

// Zender-scherm: GEEN kaart, checkpoints of voortgang (spec-antidoel).
const $ = (id) => document.getElementById(id);
const host = location.hostname;
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost');

// Test-hulp (alleen localhost): ?fakegeo=1 installeert een nep-GPS die elke seconde een positie geeft.
// window.__fakeGeoFail = true -> foutmeldingen; window.__fakeGeoAccuracy = 30 -> andere nauwkeurigheid.
if (LOCAL && new URLSearchParams(location.search).has('fakegeo') && !window.__geoProvider) {
  const pts = [];
  for (let i = 0; i <= 30; i++) pts.push([52.250 + i * 0.0001, 4.980 + i * 0.0001]);
  const watches = new Map();
  let next = 1;
  window.__geoProvider = {
    watchPosition(ok, err) {
      let i = 0;
      const id = next++;
      watches.set(id, setInterval(() => {
        if (window.__fakeGeoFail) { err?.({ code: 2, message: 'nep-fout' }); return; }
        const [lat, lon] = pts[i % pts.length]; i++;
        ok({ coords: { latitude: lat, longitude: lon, accuracy: window.__fakeGeoAccuracy ?? 6 }, timestamp: Date.now() });
      }, 1000));
      return id;
    },
    clearWatch(id) { clearInterval(watches.get(id)); watches.delete(id); },
  };
}

if (!getToken()) location.replace('/index.html');

let teamId = null;
let clock = null;
let base = null; // { elapsed, at } — elapsedMs gold op servertijd `at`
let offset = 0; // serverNow - Date.now()
let sender = null;
let tracking = false;
let lastStatus = null;
let lastSync = 0;
let socketStarted = false;

const serverNowEst = () => Date.now() + offset;
const flagKey = (k) => `ht_${k}_${teamId}`;
const getFlag = (k) => { try { return localStorage.getItem(flagKey(k)) === '1'; } catch { return false; } };
const setFlag = (k) => { try { localStorage.setItem(flagKey(k), '1'); } catch { /* privemodus */ } };

function backToLogin(msg) {
  sender?.stop();
  setToken(null);
  try { sessionStorage.setItem('ht_login_msg', msg); } catch { /* negeren */ }
  location.replace('/index.html');
}

function fatal(msg) { $('fatal').textContent = msg; $('fatal').hidden = !msg; }

function applyTeam(team, hike) {
  teamId = team.id;
  $('team-name').textContent = team.name;
  $('hike-name').textContent = hike?.name || '';
  const bg = TEAM_COLORS[team.color] || '#1f4d3a';
  const header = $('team-header');
  header.style.background = bg;
  header.style.color = team.color === 'geel' ? '#1b1b1b' : '#fff';
  document.querySelector('meta[name="theme-color"]').content = bg;
}

function applyClock(c, serverNow) {
  const prev = clock?.status;
  clock = c;
  offset = serverNow - Date.now();
  base = { elapsed: c.elapsedMs, at: serverNow };
  if (c.status === 'running' && prev !== 'running' && !getFlag('started_seen')) {
    setFlag('started_seen');
    $('started-banner').hidden = false;
    try { navigator.vibrate?.(300); } catch { /* negeren */ }
    setTimeout(() => { $('started-banner').hidden = true; }, 30000);
  }
  renderClock();
}

function renderClock() {
  if (!clock) return;
  const el = $('clock');
  const label = $('clock-label');
  el.classList.remove('small');
  label.textContent = '';
  if (clock.status === 'running') {
    el.textContent = formatDuration(base.elapsed + Math.max(0, serverNowEst() - base.at));
    if (clock.startedAt) label.textContent = `Gestart om ${formatTime(clock.startedAt)}`;
  } else if (clock.status === 'paused') {
    el.textContent = formatDuration(clock.elapsedMs);
    label.textContent = 'Gepauzeerd';
  } else if (clock.status === 'finished') {
    el.textContent = `Gefinisht — eindtijd ${formatDuration(clock.elapsedMs)}`;
    el.classList.add('small');
  } else {
    el.textContent = 'Nog niet gestart';
    el.classList.add('small');
  }
}

async function sync() {
  lastSync = Date.now();
  try {
    const data = await apiFetch('/api/patrol/status');
    fatal('');
    if (teamId === null) { applyTeam(data.team, data.hike); afterTeamKnown(); }
    applyClock(data.clock, data.serverNow);
  } catch (e) {
    if (e.status === 401) backToLogin('Je sessie is verlopen of de teamcode is gewijzigd. Log opnieuw in.');
    else if (e.status === 403) fatal(e.message || 'Deze hike is niet actief');
  }
}

function renderStatus() {
  const s = lastStatus;
  if (!s) return;
  $('st-sent').textContent = s.lastSentAt ? `${formatTime(s.lastSentAt)} (${formatAgo(Date.now() - s.lastSentAt)})` : 'nog niets';
  const acc = $('st-acc');
  if (s.lastAccuracy == null) { acc.textContent = '–'; acc.className = ''; } else {
    acc.textContent = `± ${Math.round(s.lastAccuracy)} m`;
    acc.className = s.lastAccuracy <= 10 ? 'acc-good' : s.lastAccuracy <= 25 ? 'acc-mid' : 'acc-bad';
  }
  const online = s.online && navigator.onLine;
  const conn = $('st-conn');
  conn.textContent = online ? 'online' : 'offline';
  conn.className = online ? '' : 'conn-off';
  $('st-queued').textContent = String(s.queued);
  $('st-error').textContent = s.error || '';
  $('st-error').hidden = !s.error;
  $('relogin').hidden = !s.authRequired;
}

function startTracking(withGesture) {
  if (!sender) {
    sender = startSending({
      onStatus: (s) => { lastStatus = s; renderStatus(); },
      onClock: (c) => { if (c?.status && c.status !== clock?.status) sync(); },
    });
  }
  tracking = true;
  setFlag('tracking');
  if (withGesture) {
    keepAwake();
    $('start').hidden = true;
  }
}

function afterTeamKnown() {
  if (getFlag('tracking')) {
    $('start').textContent = 'Tracking hervatten';
    // GPS mag direct verder als toestemming al gegeven is; de wake lock vraagt een tik.
    if (window.__geoProvider) startTracking(false);
    else {
      navigator.permissions?.query({ name: 'geolocation' })
        .then((p) => { if (p.state === 'granted') startTracking(false); })
        .catch(() => {});
    }
  }
  if (socketStarted || !globalThis.io) return;
  socketStarted = true;
  const socket = connectSocket();
  socket.on('clock', (msg) => { if (msg?.teamId === teamId) sync(); });
  socket.on('connect', () => { if (Date.now() - lastSync > 2000) sync(); });
}

$('start').addEventListener('click', () => startTracking(true));
$('relogin').addEventListener('click', () => backToLogin('Log opnieuw in met jullie teamcode.'));
$('dismiss-warning').addEventListener('click', () => { $('screen-warning').hidden = true; });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (tracking) $('screen-warning').hidden = false;
  sync();
});
window.addEventListener('online', renderStatus);
window.addEventListener('offline', renderStatus);

setInterval(() => {
  renderClock();
  renderStatus();
  if (Date.now() - lastSync >= 60000) sync();
}, 1000);
sync();
