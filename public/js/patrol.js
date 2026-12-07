import { apiFetch, getToken, setToken, connectSocket } from './shared/api.js';
import { formatDuration, formatAgo, formatTime } from './shared/format.js';
import { TEAM_COLORS, TEAM_ON, TEAM_LETTER } from './shared/colors.js';
import { decorate } from './shared/ui.js';
import { toonMelding, maakHerhaalFilter } from './shared/melding.js';
import { keepAwake } from './shared/wakeLock.js';
import { startSending } from './shared/geoSender.js';
import { startTelefoonCheck, meldingTeksten, bouwChecklist } from './shared/telefoonCheck.js';
import { promptContactIfMissing } from './shared/contact.js';
import { wachtrijStand } from './patrol/wachtrij.js';
import { pauzeTekst, verwerkPostPauze, klokVerschil } from './patrol/postPauze.js';

// Zender-scherm: geen checkpoints of voortgang (spec-antidoel). De tab Kaart (Uitbreiding Taak 11) toont alleen
// de eigen stip en het eigen spoor; Leaflet wordt pas bij openen van die tab geladen.
const $ = (id) => document.getElementById(id);
const host = location.hostname;
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost');

// Test-hulp (alleen localhost): ?fakegeo=1 installeert een nep-GPS die elke seconde een positie geeft.
// window.__fakeGeoFail = true -> foutmeldingen; window.__fakeGeoAccuracy = 30 -> andere nauwkeurigheid.
if (LOCAL && new URLSearchParams(location.search).has('fakegeo') && !window.__geoProvider) {
  const watches = new Map();
  let next = 1;
  window.__geoProvider = {
    watchPosition(ok, err) {
      let i = 0;
      const id = next++;
      // window.__fakeGeoMs = 20000 -> trage updates; window.__fakeGeoStap = 5 -> grotere stappen (telefooncheck, ronde 4).
      const tik = () => {
        if (!watches.has(id)) return;
        watches.set(id, setTimeout(tik, window.__fakeGeoMs ?? 1000));
        if (window.__fakeGeoFail) { err?.({ code: 2, message: 'nep-fout' }); return; }
        const s = window.__fakeGeoStap ?? 1;
        const lat = 52.250 + (i % 30) * 0.0001 * s, lon = 4.980 + (i % 30) * 0.0001 * s; i++;
        ok({ coords: { latitude: lat, longitude: lon, accuracy: window.__fakeGeoAccuracy ?? 6 }, timestamp: Date.now() });
      };
      watches.set(id, null); tik();
      return id;
    },
    clearWatch(id) { clearTimeout(watches.get(id)); watches.delete(id); },
  };
}

// QR-code (oude of doorgestuurde link) met ?code=: altijd via de loginpagina opnieuw inloggen met die code.
const qrCode = new URLSearchParams(location.search).get('code');
if (qrCode) location.replace('/?code=' + encodeURIComponent(qrCode));
else if (!getToken()) location.replace('/index.html');

/** Team-id uit de token-payload (zelfde decodering als geoSender.identityOf), werkt zonder netwerk. */
function tokenTeamId() {
  try {
    const p = JSON.parse(atob(getToken().split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return p.role === 'team' ? p.teamId : null;
  } catch { return null; }
}

let teamId = tokenTeamId();
let clock = null;
let base = null; // { elapsed, at } — elapsedMs gold op servertijd `at`
let offset = 0; // serverNow - Date.now()
let sender = null;
let tracking = false;
let lastStatus = null;
let lastSync = 0;
let syncSeq = 0;
let syncOk = false;
let socketStarted = false;
let wake = null;
let contactChecked = false;
let teamColor = null;
let patrolMap = null; // { setTrack, addFix, addTechniqueMarker, invalidate } zodra de kaart open is geweest
let mapLoading = null;
let lastFixTs = null;
const techniques = new Map(); // Uitbreiding Taak 12: seq -> { seq, label, lat, lon, at }
const techOnMap = new Set();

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

/** Patrouillemeldingen: altijd 30 s (F23), kruisje; dezelfde soort melding vervangt de vorige (sleutel). */
const PATROL_DUUR_MS = 30000;
const openMeldingen = new Map(); // sleutel -> handle
const herhaal = maakHerhaalFilter(); // zelfde tekst pas opnieuw als de toestand voorbij is (ook na kruisje)
function meld(sleutel, tekst, soort = 'info') {
  if (!herhaal.moetTonen(sleutel, tekst)) { if (!tekst) { openMeldingen.get(sleutel)?.sluit(); openMeldingen.delete(sleutel); } return; }
  openMeldingen.get(sleutel)?.sluit();
  openMeldingen.set(sleutel, toonMelding({ tekst, soort, duurMs: PATROL_DUUR_MS }));
}
let lastWakeWarn = false, lastErr = '';
let wachtrij = null; // vorige uitkomst van wachtrijStand (rustige teller, J17)
/** Fatale toestand: toast (30 s) én een blijvende regel op de pagina tot het weer werkt. */
function fatal(msg) {
  meld('fatal', msg, 'fout');
  $('fatal-tekst').textContent = msg; $('fatal-tekst').hidden = !msg;
}

/** Ronde 2 Taak 9: aangemeld, hike nog niet begonnen → wachtscherm; geen GPS, geen Start-knop. */
let wachten = false;
function setWachten(aan) {
  const wasWachten = wachten;
  wachten = aan;
  $('wacht').hidden = !aan;
  if (aan) $('pu').hidden = true;
  $('patrol-tabs').hidden = aan;
  if (aan) { $('view-status').hidden = true; $('view-kaart').hidden = true; $('view-berichten').hidden = true; }
  else if (wasWachten) showView(document.querySelector('#patrol-tabs [aria-selected="true"]')?.dataset.view || 'status');
  renderStatus();
}

function applyTeam(team, hike) {
  teamId = team.id;
  try { localStorage.setItem(`ht_team_${teamId}`, JSON.stringify({ team, hike })); } catch { /* negeren */ }
  $('team-name').textContent = team.name;
  $('hike-name').textContent = hike?.name || '';
  const disc = $('team-disc');
  const bg = TEAM_COLORS[team.color];
  teamColor = bg || null;
  disc.hidden = !bg;
  if (bg) {
    disc.textContent = TEAM_LETTER[team.color];
    disc.style.setProperty('--team', bg);
    disc.style.setProperty('--op-team', TEAM_ON[team.color]);
  }
}

function applyClock(c, serverNow) {
  const prev = clock?.status;
  clock = c;
  offset = serverNow - Date.now();
  base = { elapsed: c.elapsedMs, at: serverNow };
  if (c.status === 'running' && prev !== 'running' && !getFlag('started_seen')) {
    setFlag('started_seen');
    meld('gestart', 'Jullie tijd is gestart!', 'succes');
    try { navigator.vibrate?.(300); } catch { /* negeren */ }
  }
  renderClock();
}

/** Live regions alleen bij een echte wijziging aanraken. */
function setText(el, v) { if (el.textContent !== v) el.textContent = v; }

/** Statuskleur (Bospad): 'goed' | 'let-op' | 'fout' | '' op een statuswaarde. */
function setState(el, state) {
  el.classList.remove('ht-goed', 'ht-let-op', 'ht-fout');
  if (state) el.classList.add(`ht-${state}`);
}

const CLOCK_CHIP = { running: 'ht-chip--goed', paused: 'ht-chip--let-op', finished: 'ht-chip--goed' };

function renderClock() {
  if (!clock) return;
  const el = $('clock');
  const label = $('clock-label');
  el.classList.remove('is-klein');
  el.replaceChildren();
  let lbl = '';
  if (clock.status === 'running') {
    el.textContent = formatDuration(base.elapsed + Math.max(0, serverNowEst() - base.at));
    if (clock.startedAt) lbl = `Gestart om ${formatTime(clock.startedAt)}`;
  } else if (clock.status === 'paused') {
    el.textContent = formatDuration(clock.elapsedMs);
    lbl = 'Gepauzeerd';
  } else if (clock.status === 'finished') {
    const top = document.createElement('span');
    top.className = 'patrouille__klokpre';
    top.textContent = 'Gefinisht — eindtijd';
    const time = document.createElement('span');
    time.textContent = formatDuration(clock.elapsedMs);
    el.append(top, time);
  } else {
    el.textContent = 'Nog niet gestart';
    el.classList.add('is-klein');
  }
  setText(label, lbl);
  label.hidden = !lbl;
  label.className = `ht-chip ht-chip--dot ${CLOCK_CHIP[clock.status] || 'ht-chip--rust'}`;
}

const NIET_ACTIEF_MSG = 'Deze hike is niet actief'; // gelijk aan server/auth.js

async function sync() {
  if (nfAfgerond) return; // Ronde 3 Taak 9: hike afgerond met route naar de finish → niets meer versturen of ophalen
  lastSync = Date.now();
  const seq = ++syncSeq;
  try {
    const data = await apiFetch('/api/patrol/status');
    if (seq !== syncSeq) return; // verouderd antwoord
    syncOk = true;
    setWachten(false);
    fatal('');
    applyTeam(data.team, data.hike);
    applyClock(data.clock, data.serverNow);
    applyPostPauze(data.postPauze ?? null);
    meldVerplicht(data.wachtOpPost ?? null);
    // Ook als de socket weg was bij het behalen: banner voor nog niet geziene markeringen (vlag voorkomt herhaling).
    for (const t of data.techniques || []) { addTechnique(t); showTechniqueBanner(t); }
    applyPatrolMap(data.patrolMap !== false);
    applyNaarFinish(data.naarFinish === true);
    applyPowerups(data.powerups || []);
    mijnCodeAan = data.mijnFinishCode === true; renderMijnCode();
    laadBerichten();
    connectSocketWhenReady();
    if (!contactChecked) { contactChecked = true; promptContactIfMissing($('contact-prompt')).then((ok) => { if (!ok) contactChecked = false; }); }
  } catch (e) {
    if (seq !== syncSeq) return;
    syncOk = false;
    if (e.status === 401) backToLogin('Je sessie is verlopen of de teamcode is gewijzigd. Log opnieuw in.');
    else if (e.status === 403 && e.data?.wachten) {
      if (e.data.team) applyTeam(e.data.team, e.data.hike);
      stopTracking(); fatal(''); setWachten(true);
    } // poll elke 10 s (syncOk = false)
    // Alleen "hike niet actief" (NIET_ACTIEF_MSG in server/auth.js) is afgerond; "team uitgezet" e.d. niet.
    else if (e.status === 403 && e.message === NIET_ACTIEF_MSG && hikeAfgerond()) { stopTracking(); fatal(''); }
    else if (e.status === 403) { setWachten(false); stopTracking(); fatal(e.message || 'Deze hike is niet actief'); }
    else fatal('Geen verbinding met de server');
  }
}


function renderStatus() {
  const wakeOk = !!wake?.active();
  setText($('st-track'), !tracking ? 'niet actief' : lastStatus?.authRequired ? 'gepauzeerd' : 'actief');
  setState($('st-track'), !tracking ? '' : lastStatus?.authRequired ? 'let-op' : 'goed');
  const wakeWarn = !!wake && !wakeOk && document.visibilityState === 'visible';
  if (wakeWarn !== lastWakeWarn) { lastWakeWarn = wakeWarn; meld('wake', !wakeWarn ? '' : 'Scherm-aan-slot werkt niet. Houd het scherm zelf aan.'); }
  const needTap = tracking && !wakeOk && (!wake || wake.supported());
  toonChecklist(!tracking && !wachten && !checklistDicht);
  $('start').hidden = wachten || (tracking && !needTap);
  $('start').textContent = tracking ? 'Scherm aan houden' : 'Start tracking';
  $('wake-hint').hidden = !needTap;
  const s = lastStatus;
  if (!s) {
    const conn = $('st-conn');
    conn.textContent = navigator.onLine ? 'online' : 'offline';
    setState(conn, navigator.onLine ? 'goed' : 'fout');
    return;
  }
  const sent = $('st-sent');
  sent.textContent = s.lastSentAt ? `${formatTime(s.lastSentAt)} (${formatAgo(Date.now() - s.lastSentAt)})` : 'nog niets';
  sent.classList.toggle('ht-num', !!s.lastSentAt); // getallen in cijferfont, woorden in tekstfont
  const age = s.lastSentAt ? Date.now() - s.lastSentAt : Infinity;
  setState(sent, !tracking || (!s.lastSentAt && !s.queued) ? '' : age > 180000 ? 'fout' : age > 60000 ? 'let-op' : '');
  const acc = $('st-acc');
  acc.classList.toggle('ht-num', s.lastAccuracy != null);
  if (s.lastAccuracy == null) { acc.textContent = '–'; setState(acc, ''); } else {
    acc.textContent = `± ${Math.round(s.lastAccuracy)} m`;
    setState(acc, s.lastAccuracy <= 10 ? 'goed' : s.lastAccuracy <= 25 ? 'let-op' : 'fout');
  }
  const online = s.online && navigator.onLine;
  const conn = $('st-conn');
  conn.textContent = online ? 'online' : 'offline';
  setState(conn, online ? 'goed' : 'fout');
  wachtrij = wachtrijStand({ queued: s.queued, online, lastSentAt: s.lastSentAt, tracking }, Date.now(), wachtrij);
  const q = $('st-queued');
  setText(q, wachtrij.tekst);
  q.classList.toggle('ht-num', wachtrij.getal); // cijferfont alleen als er een getal staat
  setState(q, wachtrij.toestand);
  const err = s.authRequired ? '' : (s.error || '');
  if (err !== lastErr) { lastErr = err; meld('fout', err, 'fout'); }
  $('relogin').hidden = !s.authRequired;
}

// Ronde 4 Taak 2 (H2, M2): checklist vóór "Start tracking" (dicht te tikken, terug bij elke nieuwe start) en
// telefoonmeldingen (batterij, iPhone-energiemodus, trage GPS) zolang er getrackt wordt.
let checklistDicht = false;
let checklistEl = null;
function toonChecklist(aan) {
  if (aan && !checklistEl) { checklistEl = bouwChecklist({ onDicht: () => { checklistDicht = true; checklistEl = null; } }); $('start').before(checklistEl); }
  else if (!aan && checklistEl) { checklistEl.remove(); checklistEl = null; }
}
let telCheck = null;
let lastTelPos = null;
function toonTelefoon(stand) {
  const t = meldingTeksten(stand ?? {});
  meld('tel-batterij', t.batterij); meld('tel-energie', t.energie); meld('tel-traag', t.traag);
}

function startTracking(withGesture) {
  if (!sender) {
    telCheck = startTelefoonCheck({ onWijziging: toonTelefoon });
    window.__telefoonCheck = telCheck; // testhulp (stand() uitlezen in de browsercontrole)
    sender = startSending({
      telefoon: () => telCheck?.stand(),
      onStatus: (s) => {
        if (s.lastPosition && s.lastPosition !== lastTelPos) { lastTelPos = s.lastPosition; telCheck?.bijUpdate(s.lastPosition); }
        lastStatus = s; renderStatus(); feedMap(s);
      },
      onClock: (c) => { if (c?.status && c.status !== clock?.status) sync(); },
    });
  }
  tracking = true;
  setFlag('tracking');
  if (withGesture) {
    if (!wake) { wake = keepAwake(); wake.onChange(renderStatus); } else if (!wake.active()) wake.acquire();
  }
  renderStatus();
}

/** Hike niet actief / geen toegang: zender stoppen en niet automatisch hervatten. */
function stopTracking() {
  sender?.stop();
  sender = null;
  telCheck?.stop(); telCheck = null; toonTelefoon(null);
  checklistDicht = false; // checklist komt bij een nieuwe start terug
  lastStatus = null;
  wachtrij = null; setText($('st-queued'), '–'); $('st-queued').classList.remove('ht-num'); setState($('st-queued'), '');
  tracking = false;
  try { localStorage.removeItem(flagKey('tracking')); } catch { /* negeren */ }
  renderStatus();
}

function resumeIfNeeded() {
  if (teamId == null) return;
  try {
    const cached = JSON.parse(localStorage.getItem(`ht_team_${teamId}`) || 'null');
    if (cached) applyTeam(cached.team, cached.hike);
  } catch { /* negeren */ }
  if (getFlag('tracking')) {
    // GPS mag direct verder als toestemming al gegeven is; de wake lock vraagt een tik.
    if (window.__geoProvider) startTracking(false);
    else {
      navigator.permissions?.query({ name: 'geolocation' })
        .then((p) => { if (p.state === 'granted') startTracking(false); })
        .catch(() => {});
    }
  }
}

let ioLoading = false;
function connectSocketWhenReady() {
  if (socketStarted) return;
  if (!globalThis.io) {
    // Offline geladen: socket.io-client later alsnog laden.
    if (ioLoading) return;
    ioLoading = true;
    const sc = document.createElement('script');
    sc.src = '/socket.io/socket.io.js';
    sc.onload = () => { ioLoading = false; connectSocketWhenReady(); };
    sc.onerror = () => { ioLoading = false; sc.remove(); };
    document.head.append(sc);
    return;
  }
  socketStarted = true;
  const socket = connectSocket();
  socket.on('clock', (msg) => { if (msg?.teamId === teamId) sync(); });
  socket.on('connect', () => { if (Date.now() - lastSync > 2000) sync(); });
  socket.on('technique', (t) => { addTechnique(t); showTechniqueBanner(t); });
  socket.on('patrolMap', (m) => applyPatrolMap(m?.patrolMap !== false));
  socket.on('bericht', (m) => { voegBerichtToe(m); meldBericht(m); });
  socket.on('postPauze', (p) => { if (p?.teamId === teamId) onPostPauze(p); });
  socket.on('postVerplicht', (p) => { if (p?.teamId === teamId) meldVerplicht(p); });
}

// ---- Ronde 6 Taak 6 (J6–J10): pauze bij een post. De stand komt altijd uit /api/patrol/status (ook na herladen of op
// een tweede telefoon); het realtime-bericht geeft alleen de melding, de regel "we controleren het nog even" en de +m:ss.
let postPauze = null; // { postNaam, sinds, eindigtOm } | null
let postTik = null;
let plusTot = 0;
function applyPostPauze(p) {
  postPauze = p;
  if (!p) zetTwijfel(null);
  renderPostPauze();
  clearInterval(postTik); postTik = null;
  if (p?.eindigtOm != null || plusTot > Date.now()) postTik = setInterval(renderPostPauze, 1000);
}
function renderPostPauze() {
  $('post-pauze').hidden = !postPauze;
  if (postPauze) setText($('post-pauze-tekst'), pauzeTekst(postPauze, serverNowEst()));
  if (plusTot && Date.now() >= plusTot) { plusTot = 0; $('post-plus').hidden = true; }
  if (!postPauze && !plusTot && postTik) { clearInterval(postTik); postTik = null; }
}
function zetTwijfel(t) { $('post-twijfel').hidden = !t; if (t) setText($('post-twijfel'), t); }
function piep() {
  try { navigator.vibrate?.(300); } catch { /* negeren */ }
  try {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!A) return;
    const a = new A(); const o = a.createOscillator(); const g = a.createGain();
    o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + 0.2); o.onended = () => a.close();
  } catch { /* geen geluid mogelijk */ }
}
function onPostPauze(p) {
  if (p.bevestigdOp) offset = klokVerschil(p.bevestigdOp);
  const r = verwerkPostPauze(p);
  if (r.twijfel !== undefined) zetTwijfel(r.twijfel);
  if (r.plus) {
    $('post-plus').textContent = r.plus; $('post-plus').hidden = false; plusTot = Date.now() + 30000;
    if (!postTik) postTik = setInterval(renderPostPauze, 1000);
  }
  if (r.melding) {
    // Eén sleutel: de nieuwe stand vervangt de vorige melding. Herhaalfilter niet gebruiken (zelfde tekst mag opnieuw).
    openMeldingen.get('post')?.sluit();
    openMeldingen.set('post', toonMelding({ tekst: r.melding.tekst, detail: r.melding.detail, soort: p.status === 'uit' ? 'succes' : 'info', duurMs: PATROL_DUUR_MS }));
    piep();
  }
  if (p.status === 'aan' || p.status === 'uit') sync(); // stand opnieuw uit de server
}

// ---- Ronde 6 Taak 8 (Q6 beveiliging 4): verplichte post nog niet gezien. De server stuurt dit één keer per post; na herladen of op
// een tweede telefoon komt het uit /api/patrol/status zolang het geldt. Per post één keer per telefoon tonen (localStorage).
function meldVerplicht(w) {
  if (!w?.tekst) return;
  const sleutel = `ht_verplicht_${teamId}_${w.checkpointId}`;
  try { if (localStorage.getItem(sleutel)) return; localStorage.setItem(sleutel, '1'); } catch { /* negeren */ }
  openMeldingen.get('verplicht')?.sluit();
  openMeldingen.set('verplicht', toonMelding({ tekst: w.tekst, soort: 'info', duurMs: PATROL_DUUR_MS }));
  piep();
}

// ---- Ronde 2 Taak 13: berichten van de leiding (alleen lezen; de server stuurt alleen wat voor dit team is) ----
let berichten = [];
let ongelezen = 0;
let berichtenGeladen = false;
function zetOngelezen(n) {
  ongelezen = n;
  const b = $('berichten-count'); b.hidden = !n; b.textContent = String(n);
}
const tijdHM = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function renderBerichten() {
  // Nieuwste bovenaan: er is geen invoerveld, dus het laatste bericht hoort meteen in beeld.
  $('berichten-lijst').replaceChildren(...[...berichten].reverse().map((m) => {
    const li = document.createElement('li'); li.className = 'ht-kaart patrouille__bericht';
    const meta = document.createElement('p'); meta.className = 'patrouille__berichtmeta';
    const van = document.createElement('strong'); van.textContent = m.van.naam;
    const t = document.createElement('time'); t.className = 'ht-num'; t.dateTime = new Date(m.at).toISOString(); t.textContent = tijdHM(m.at);
    meta.append(van, ' · ', t);
    const p = document.createElement('p'); p.className = 'patrouille__berichttekst'; p.textContent = m.tekst;
    li.append(meta, p);
    return li;
  }));
  $('berichten-leeg').hidden = berichten.length > 0;
}
function voegBerichtToe(m) {
  if (!m || berichten.some((x) => x.id === m.id)) return false;
  berichten.push(m); berichten.sort((a, b) => a.at - b.at || a.id - b.id);
  renderBerichten();
  return true;
}
const gemeld = new Set(); // bericht-id's die al gemeld zijn (socket én poll): nooit twee keer melden of tellen
function meldBericht(m) {
  if (gemeld.has(m.id)) return;
  gemeld.add(m.id);
  meld(`bericht:${m.id}`, `Bericht van ${m.van.naam}: ${m.tekst}`);
  if ($('view-berichten').hidden) zetOngelezen(ongelezen + 1);
}
async function laadBerichten() {
  try {
    const r = await apiFetch('/api/patrol/messages');
    // Samenvoegen i.p.v. vervangen: een antwoord dat vóór een socketbericht vertrok, poetst dat bericht niet weg.
    const nieuw = r.berichten.filter((m) => !berichten.some((x) => x.id === m.id));
    if (!berichtenGeladen) for (const m of r.berichten) gemeld.add(m.id); // eerste keer: alles is al oud
    for (const m of nieuw) voegBerichtToe(m);
    // Gemist terwijl de socket weg was: alsnog melden (gemeld-set voorkomt een tweede melding/teller).
    for (const m of nieuw) meldBericht(m);
    berichtenGeladen = true;
  } catch { /* volgende sync opnieuw */ }
}

/** Uitbreiding Taak 12: afgeronde routetechniek bewaren en (als de kaart open is geweest) permanent tonen. */
function addTechnique(t) {
  if (!t || !Number.isInteger(t.seq)) return;
  techniques.set(t.seq, t);
  if (!patrolMap || techOnMap.has(t.seq)) return;
  techOnMap.add(t.seq);
  try { patrolMap.addTechniqueMarker({ lat: t.lat, lon: t.lon, label: `${t.label} afgerond` }); } catch { /* kaartfout */ }
}

/** Eén keer per behaalde techniek een banner op het statusscherm. */
function showTechniqueBanner(t) {
  if (!t?.label || getFlag(`tech_seen_${t.seq}`)) return;
  setFlag(`tech_seen_${t.seq}`);
  meld(`tech${t.seq}`, `${t.label} afgerond!`, 'succes');
  try { navigator.vibrate?.(300); } catch { /* negeren */ }
}

/** Nieuwe eigen positie uit de zender direct op de kaart (alleen als die al open is geweest). */
function feedMap(s) {
  const p = s?.lastPosition;
  // Ronde 3 Taak 9: eerste positie, of > 25 m naast de getekende lijn → route naar de finish direct verversen.
  // Onnauwkeurige GPS (> 25 m) telt niet als afwijking: dan alleen de 30-s-verversing (scheelt last bij Stop alle).
  if (naarFinishAan && p && (!nfRoute || (!(s.lastAccuracy > NF_AFWIJKING_M) && afstandTotLijnM(p, nfRoute.pad) > NF_AFWIJKING_M))) vernieuwNaarFinish();
  if (velMap && p && !$('pu-kaartvel').hidden) { try { velMap.addFix({ lat: p.lat, lon: p.lon, accuracy: s.lastAccuracy, ts: p.ts }); } catch { /* kaartfout */ } }
  if (!patrolMap || !p || p.ts === lastFixTs) return;
  lastFixTs = p.ts;
  try { patrolMap.addFix({ lat: p.lat, lon: p.lon, accuracy: s.lastAccuracy, ts: p.ts }); } catch { /* kaartfout raakt tracking niet */ }
}

function loadAsset(tag, attrs) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(tag);
    Object.assign(el, attrs);
    el.onload = resolve;
    el.onerror = () => { el.remove(); reject(new Error('laden mislukt')); };
    document.head.append(el);
  });
}

// Ronde 2 Taak 10-review: kaart zonder spoor gebouwd (offline of kaart net uitgezet) → bij volgende opening opnieuw proberen.
let trackLoaded = false;
async function loadTrackLater() {
  if (nfAfgerond) return;
  try {
    const track = await apiFetch('/api/patrol/track');
    trackLoaded = true;
    patrolMap?.setTrack(track.fixes);
    if (lastStatus) { lastFixTs = null; feedMap(lastStatus); }
  } catch { /* nog steeds niet: volgende keer */ }
}

/** Leaflet en de kaartmodule laden (ook voor het kaartvel van "Breng mij terug"). */
async function loadMapModule() {
  if (!window.L) {
    await Promise.all([
      loadAsset('link', { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' }),
      loadAsset('script', { src: '/vendor/leaflet/leaflet.js' }),
    ]);
  }
  return (await import('./patrol/map.js')).createPatrolMap;
}

/** Leaflet + kaartmodule lui laden; fouten blijven binnen de kaarttab. */
async function openMap() {
  if (patrolMap) { patrolMap.invalidate(); if (!trackLoaded) loadTrackLater(); return; }
  try {
    mapLoading ??= (async () => {
      const createPatrolMap = await loadMapModule();
      let track = null;
      if (!nfAfgerond) try { track = await apiFetch('/api/patrol/track'); trackLoaded = true; } catch { /* offline of kaart net uit: later opnieuw */ }
      // Instelling van de hike (Taak 11-review): zelfde nauwkeurigheidsgrens voor live fixes als op de server.
      const m = createPatrolMap($('patrol-map'), { color: teamColor || undefined, maxAccuracyM: track?.maxAccuracyM });
      if (track) m.setTrack(track.fixes);
      return m;
    })();
    patrolMap = await mapLoading;
    meld('kaart', '');
    patrolMap.invalidate();
    for (const t of techniques.values()) addTechnique(t);
    if (lastStatus) { lastFixTs = null; feedMap(lastStatus); }
    tekenNaarFinish();
  } catch {
    mapLoading = null;
    meld('kaart', 'Kaart kan nu niet laden. Tracking loopt gewoon door.');
  }
}

/** Ronde 2 Taak 10: leiding zet de live kaart aan/uit. Uit → tabblad Kaart weg (en terug naar Status als die open stond).
 *  De kaartmodule blijft laadbaar: Taak 12 ("Breng mij terug") kan de eigen positie + één route tonen, ook als dit uit staat. */
let kaartAan = true;
let leidingKaartAan = true; // instelling van leiding; Ronde 3 Taak 9: na een stop door leiding is de kaart er altijd
function applyPatrolMap(leidingAan) {
  leidingKaartAan = leidingAan;
  const aan = leidingAan || naarFinishAan || nfAfgerond;
  kaartAan = aan;
  const tab = document.querySelector('#patrol-tabs [data-view="kaart"]');
  if (tab) tab.hidden = !aan;
  // Nog maar één tabblad over → hele tabbalk weg (niet tijdens het wachtscherm, dat beheert de balk zelf).
  // Ronde 2 Taak 13: Berichten is er altijd, dus met de kaart uit blijven Status + Berichten staan.
  if (!wachten) $('patrol-tabs').hidden = document.querySelectorAll('#patrol-tabs [data-view]:not([hidden])').length <= 1;
  if (!aan && !$('view-kaart').hidden) showView('status');
}

function showView(view) {
  if (view === 'kaart' && !kaartAan) view = 'status';
  for (const b of document.querySelectorAll('#patrol-tabs [data-view]')) b.setAttribute('aria-selected', String(b.dataset.view === view));
  $('view-status').hidden = view !== 'status';
  $('view-kaart').hidden = view !== 'kaart';
  $('view-berichten').hidden = view !== 'berichten';
  if (view === 'kaart') openMap();
  if (view === 'berichten') zetOngelezen(0);
}

// ---- Ronde 3 Taak 9 (G11, L9): route naar de finish na een stop door leiding ----
// Vlag uit /api/patrol/status (socket 'clock' → sync, anders de poll). Kaart altijd zichtbaar zolang de klok gestopt is;
// route elke 30 s en direct bij > 25 m afwijking vernieuwen. Na "Hike afronden" (403) blijven de laatste route en de eigen
// stip lokaal staan; er gaat dan niets meer naar de server.
const NF_VERVERS_MS = 30_000, NF_AFWIJKING_M = 25, NF_MIN_GAP_MS = 5_000;
let naarFinishAan = false;
let nfAfgerond = false;
let nfRoute = null; // { pad, afstandM, loopMin, bijbenadering, finish }
let nfBezig = false, nfLaatst = 0, nfGefit = false, lokaleWatch = null;
const nfKey = () => `ht_naarfinish_${teamId}`;

/** Afstand (m) van punt p tot de polyline pad [[lat, lon], …] (lokale vlakke benadering). */
function afstandTotLijnM(p, pad) {
  if (!pad?.length) return Infinity;
  const ky = 111_320, kx = Math.cos((p.lat * Math.PI) / 180) * 111_320;
  const xy = ([lat, lon]) => [(lon - p.lon) * kx, (lat - p.lat) * ky];
  if (pad.length === 1) return Math.hypot(...xy(pad[0]));
  let best = Infinity;
  for (let i = 0; i < pad.length - 1; i++) {
    const [ax, ay] = xy(pad[i]), [bx, by] = xy(pad[i + 1]);
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

function nfTekst() {
  if (nfAfgerond) return 'De hike is afgerond. Volg de route naar de finish.';
  if (!nfRoute) return 'De leiding heeft jullie tijd gestopt. Loop naar de finish. De route komt zodra we jullie positie weten.';
  const ongeveer = nfRoute.bijbenadering ? ' Rechte lijn, ongeveer.' : '';
  return `De leiding heeft jullie tijd gestopt. Loop naar de finish: ${afstand(nfRoute.afstandM)}, ± ${nfRoute.loopMin} min.${ongeveer}`;
}
function renderNaarFinish() {
  $('nf-balk').hidden = !(naarFinishAan || nfAfgerond);
  setText($('nf-tekst'), nfTekst());
}

function tekenNaarFinish() {
  if (!patrolMap || !nfRoute || !(naarFinishAan || nfAfgerond)) return;
  try { patrolMap.showFinishRoute(nfRoute.pad, { fit: !nfGefit }); nfGefit = true; } catch { /* kaartfout */ }
}

function applyNaarFinish(aan) {
  if (nfAfgerond) return;
  const was = naarFinishAan;
  naarFinishAan = aan;
  applyPatrolMap(leidingKaartAan);
  if (aan && !was) { nfGefit = false; nfLaatst = 0; showView('kaart'); vernieuwNaarFinish(true); }
  // Altijd opruimen als de vlag uit is (ook na herladen + Hervat): anders toont "Hike afronden" later een oude route.
  if (!aan) {
    nfRoute = null;
    if (was) patrolMap?.clearFinishRoute();
    try { localStorage.removeItem(nfKey()); } catch { /* negeren */ }
  }
  renderNaarFinish();
}

async function vernieuwNaarFinish(force = false) {
  if (!naarFinishAan || nfAfgerond || nfBezig) return;
  const p = lastStatus?.lastPosition;
  if (!p) { renderNaarFinish(); return; }
  if (!force && Date.now() - nfLaatst < NF_MIN_GAP_MS) return;
  nfBezig = true; nfLaatst = Date.now();
  try {
    const r = await apiFetch(`/api/patrol/naar-finish?from=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`);
    if (!naarFinishAan || nfAfgerond) return;
    nfRoute = r;
    try { localStorage.setItem(nfKey(), JSON.stringify(r)); } catch { /* privemodus */ }
    tekenNaarFinish();
  } catch (e) {
    if (e.status === 401) backToLogin('Je sessie is verlopen of de teamcode is gewijzigd. Log opnieuw in.');
    else if (e.status === 403 || e.status === 409) sync(); // hike afgerond of klok loopt weer: status bepaalt de rest
  } finally { nfBezig = false; renderNaarFinish(); }
}

/** Hike afgerond (403). Was de patrouille op weg naar de finish, dan blijven route en eigen stip lokaal staan. */
function hikeAfgerond() {
  if (nfAfgerond) return true;
  let route = nfRoute;
  if (!route) { try { route = JSON.parse(localStorage.getItem(nfKey()) || 'null'); } catch { route = null; } }
  if (!route?.pad?.length) return false;
  nfAfgerond = true; nfRoute = route; naarFinishAan = false; nfGefit = false;
  setWachten(false);
  applyPatrolMap(leidingKaartAan);
  showView('kaart');
  tekenNaarFinish();
  renderNaarFinish();
  // Eigen stip blijft meebewegen: GPS alleen lokaal, er wordt niets verstuurd.
  const geo = window.__geoProvider || navigator.geolocation;
  if (lokaleWatch == null && geo?.watchPosition) {
    try {
      lokaleWatch = geo.watchPosition((pos) => {
        try { patrolMap?.addFix({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, ts: pos.timestamp }); } catch { /* kaartfout */ }
      }, () => {}, { enableHighAccuracy: true, maximumAge: 0 });
    } catch { /* geen GPS */ }
  }
  return true;
}

// ---- Ronde 2 Taak 12: power-ups (F13, K7) ----
// Alleen de aangezette power-ups (uit /api/patrol/status). Eén Idempotency-Key per bevestigde aankoop; bij een
// netwerkfout blijft die sleutel bewaard en gebruikt de volgende poging hem opnieuw (geen dubbele straftijd).
let powerups = [];
let puKeuze = null; // power-up waarvoor de bevestiging open staat
let puBezig = false;
// Taak 10 (G12): sleutel per team en soort in sessionStorage, zodat hij herladen overleeft. Hij wordt alleen gewist bij
// een antwoord met status 2xx of 4xx (dan is zeker wat de server deed). Bij 5xx, time-out of geen verbinding blijft hij
// bewaard en gebruikt de volgende poging (ook na herladen) dezelfde sleutel: de server rekent dan nooit dubbel.
// Een antwoord dat dan terugkomt is het antwoord op DIE eerdere aankoop (`herhaald: true`).
const PU_TIMEOUT_MS = 20_000;
const puSleutelKey = (soort) => `ht_pusleutel_${teamId}_${soort}`;
function sleutelVoor(soort) {
  try { const s = sessionStorage.getItem(puSleutelKey(soort)); if (s) return s; } catch { /* negeren */ }
  const n = nieuweSleutel();
  try { sessionStorage.setItem(puSleutelKey(soort), n); } catch { /* negeren: dan alleen deze poging */ }
  return n;
}
function wisSleutel(soort) { try { sessionStorage.removeItem(puSleutelKey(soort)); } catch { /* negeren */ } }
/** Alleen bij 2xx of 4xx staat vast wat de server deed; bij 5xx/time-out/geen verbinding de sleutel bewaren.
 * Uitzondering 401/403 (fix): die komen van de auth-controle vóór de sleutelcontrole van de server, dus een eerdere
 * poging kan al geboekt zijn → sleutel bewaren, anders kost een nieuwe poging na herinloggen/heractiveren dubbel. */
function moetSleutelWissen(status) { return status != null && status >= 200 && status < 500 && status !== 401 && status !== 403; }
const puTijd = (ts) => new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
let laatsteTerug = null; // { a, tekst } van de laatste "Breng mij terug" (opnieuw tonen zonder nieuwe aankoop)
let velOpener = null;
let velMap = null;

function nieuweSleutel() {
  try { if (crypto?.randomUUID) return crypto.randomUUID(); } catch { /* niet-beveiligde context */ }
  const r = new Uint8Array(16);
  try { crypto.getRandomValues(r); } catch { for (let i = 0; i < r.length; i++) r[i] = Math.floor(Math.random() * 256); }
  return `${Date.now().toString(36)}-${[...r].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const minuten = (n) => (n === 1 ? '1 minuut' : `${n} minuten`);
/** Afstand in gewone woorden: tientallen meters, vanaf 1 km in kilometers met één decimaal. */
function afstand(m) {
  if (m == null) return '';
  if (m >= 1000) return `${(Math.round(m / 100) / 10).toLocaleString('nl-NL')} km`;
  return `${Math.max(10, Math.round(m / 10) * 10)} m`;
}

function applyPowerups(lijst) {
  const sleutel = JSON.stringify(lijst);
  if (sleutel !== JSON.stringify(powerups)) {
    powerups = lijst;
    const box = $('pu-lijst');
    box.replaceChildren(...lijst.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ht-btn ht-btn--secundair ht-btn--blok';
      b.dataset.soort = p.soort;
      const naam = document.createElement('span');
      naam.textContent = p.naam;
      const straf = document.createElement('span');
      straf.className = 'patrouille__pustraf ht-num';
      straf.textContent = p.strafMin ? `+${p.strafMin} min` : 'gratis';
      b.append(naam, straf);
      b.disabled = puBezig;
      b.addEventListener('click', () => vraagBevestiging(p.soort));
      return b;
    }));
    // Een power-up die net is uitgezet: open bevestiging sluiten.
    if (puKeuze && !lijst.some((p) => p.soort === puKeuze)) sluitBevestiging();
  }
  $('pu').hidden = wachten || !lijst.length;
}

function vraagBevestiging(soort) {
  const p = powerups.find((x) => x.soort === soort);
  if (!p || puBezig) return;
  puKeuze = soort;
  $('pu-vraag').textContent = p.strafMin ? `Dit kost ${minuten(p.strafMin)} straftijd. Doorgaan?` : 'Dit kost geen straftijd. Doorgaan?';
  $('pu-bevestig').hidden = false;
  $('pu-ja').disabled = false;
  $('pu-ja').focus();
}
function sluitBevestiging() { puKeuze = null; $('pu-bevestig').hidden = true; }

function zetBezig(aan) {
  puBezig = aan;
  for (const b of $('pu-lijst').querySelectorAll('button')) b.disabled = aan;
  $('pu-ja').disabled = aan;
  $('pu-ja').textContent = aan ? 'Bezig…' : 'Ja, kopen';
}

async function koop() {
  const soort = puKeuze;
  if (!soort || puBezig) return;
  zetBezig(true);
  const key = sleutelVoor(soort);
  try {
    const r = await apiFetch(`/api/patrol/powerups/${soort}`, { method: 'POST', body: {}, headers: { 'Idempotency-Key': key }, timeoutMs: PU_TIMEOUT_MS });
    // Fix: alleen een geldig antwoord wist de sleutel; anders als mislukte poging behandelen (sleutel blijft).
    if (!r || typeof r.antwoord !== 'object' || r.antwoord === null) { const f = new Error('Ongeldig antwoord'); f.ongeldig = true; throw f; }
    wisSleutel(soort);
    sluitBevestiging();
    toonAntwoord(soort, r.antwoord, r.herhaald ? r.at : null);
  } catch (e) {
    if (moetSleutelWissen(e.status)) { wisSleutel(soort); sluitBevestiging(); } // 4xx (niet 401/403): de server weigerde, geen straf gerekend
    if (e.status === 401) { backToLogin('Je sessie is verlopen of de teamcode is gewijzigd. Log opnieuw in.'); return; }
    const opnieuw = 'Probeer het zo nog eens, je betaalt dan niet dubbel.';
    meld('powerup', e.ongeldig ? `Er ging iets mis. ${opnieuw}` : !e.status ? `Geen verbinding. ${opnieuw}` : e.status >= 500 ? `Er ging iets mis op de server. ${opnieuw}` : e.message, 'fout');
  } finally { zetBezig(false); }
}

function antwoordTekst(soort, a) {
  if (soort === 'opRoute') return a.opRoute ? 'Ja, je loopt op de route' : `Nee, je bent ongeveer ${afstand(a.afstandM)} van de route`;
  if (soort === 'welkKruispunt') return `Je bent bij kruispunt ${a.nummer}`;
  const doel = a.nummer == null ? 'Loop terug naar het begin van de route' : `Loop terug naar kruispunt ${a.nummer}`;
  return a.bijbenadering ? `${doel} (rechte lijn, ongeveer)` : doel;
}

function toonAntwoord(soort, a, herhaaldAt = null) {
  meld('powerup', '');
  const basis = antwoordTekst(soort, a);
  // Taak 10: een herhaald antwoord (sleutel van een eerdere aankoop) niet als nieuw tonen.
  const tekst = herhaaldAt != null ? `Dit had je om ${puTijd(herhaaldAt)} al gekocht: ${basis}` : basis;
  $('pu-antwoord-tekst').textContent = tekst;
  $('pu-antwoord').hidden = false;
  if (soort === 'terugNaarLaatste') laatsteTerug = { a, tekst };
  $('pu-toon-route').hidden = soort !== 'terugNaarLaatste';
  try { navigator.vibrate?.(200); } catch { /* negeren */ }
  if (soort === 'terugNaarLaatste') toonTerug(a, tekst);
  else $('pu-antwoord').scrollIntoView({ block: 'nearest' });
}

/** "Breng mij terug": kaart aan → op de tab Kaart; kaart uit → kaartvel met alleen eigen positie en deze route. */
async function toonTerug(a, tekst) {
  const label = a.nummer == null ? 'Begin van de route' : `Kruispunt ${a.nummer}`;
  if (kaartAan) {
    showView('kaart');
    await mapLoading?.catch(() => null);
    if (patrolMap) {
      patrolMap.showRoute(a.pad, label);
      $('pu-kaartbalk-tekst').textContent = tekst; $('pu-kaartbalk').hidden = false; // instructie ook op de Kaart-tab
      return;
    }
  }
  $('pu-kaartvel-titel').textContent = tekst;
  if ($('pu-kaartvel').hidden) velOpener = document.activeElement;
  $('pu-kaartvel').hidden = false;
  $('pu-kaartvel-dicht').focus();
  try {
    if (!velMap) {
      const createPatrolMap = await loadMapModule();
      velMap = createPatrolMap($('pu-kaartvel-map'), { color: teamColor || undefined, spoor: false });
    }
    const p = lastStatus?.lastPosition;
    if (p) velMap.addFix({ lat: p.lat, lon: p.lon, accuracy: lastStatus.lastAccuracy, ts: p.ts });
    velMap.showRoute(a.pad, label);
  } catch {
    meld('kaart', 'Kaart kan nu niet laden. Tracking loopt gewoon door.');
  }
}

$('pu-knop').addEventListener('click', () => {
  const open = $('pu-lijst').hidden;
  $('pu-lijst').hidden = !open;
  $('pu-knop').setAttribute('aria-expanded', String(open));
  if (!open) sluitBevestiging();
});
$('pu-ja').addEventListener('click', koop);
$('pu-nee').addEventListener('click', () => { sluitBevestiging(); });
$('pu-antwoord-dicht').addEventListener('click', () => { $('pu-antwoord').hidden = true; });
$('pu-toon-route').addEventListener('click', () => { if (laatsteTerug) toonTerug(laatsteTerug.a, laatsteTerug.tekst); });
$('pu-kaartbalk-dicht').addEventListener('click', () => { $('pu-kaartbalk').hidden = true; });
function sluitKaartvel() {
  $('pu-kaartvel').hidden = true;
  const terug = velOpener?.isConnected && !velOpener.closest('[hidden]') ? velOpener : $('pu-toon-route');
  velOpener = null;
  if (!terug.hidden) terug.focus();
}
$('pu-kaartvel-dicht').addEventListener('click', sluitKaartvel);
// Kaartvel is modaal: Escape sluit, Tab blijft binnen het vel.
document.addEventListener('keydown', (e) => {
  const vel = $('pu-kaartvel');
  if (vel.hidden) return;
  if (e.key === 'Escape') { sluitKaartvel(); return; }
  if (e.key !== 'Tab') return;
  const f = [...vel.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hidden && x.offsetParent !== null);
  if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
});

// ---- Ronde 5 Taak 3 (P4): "Mijn finish-code" (leiding scant de patrouille; alleen met een lopende klok) ----
let mijnCodeAan = false, mijnCodeOpener = null;
function renderMijnCode() {
  const toon = mijnCodeAan && (clock?.status === 'running' || clock?.status === 'paused') && !wachten;
  $('mijn-code-knop').hidden = !toon;
  if (!toon && !$('mijn-code').hidden) sluitMijnCode();
}
async function openMijnCode() {
  mijnCodeOpener = document.activeElement;
  $('mijn-code').hidden = false;
  $('mijn-code-dicht').focus();
  const plek = $('mijn-code-qr');
  plek.replaceChildren(Object.assign(document.createElement('p'), { className: 'ht-muted', textContent: 'Laden…' }));
  try {
    const r = await fetch('/api/scan/mijn-code.svg', { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) { let m = `Fout ${r.status}`; try { m = (await r.json()).error || m; } catch { /* geen json */ } throw new Error(m); }
    const svg = new DOMParser().parseFromString(await r.text(), 'image/svg+xml').documentElement;
    if (svg.nodeName !== 'svg') throw new Error('Laden mislukt');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Mijn finish-code');
    plek.replaceChildren(document.importNode(svg, true));
  } catch (e) {
    plek.replaceChildren(Object.assign(document.createElement('p'), { className: 'ht-veld__fout', textContent: e.message || 'Geen verbinding' }));
  }
}
function sluitMijnCode() {
  $('mijn-code').hidden = true;
  if (mijnCodeOpener?.isConnected && !mijnCodeOpener.hidden) mijnCodeOpener.focus();
}
$('mijn-code-knop').addEventListener('click', openMijnCode);
$('mijn-code-dicht').addEventListener('click', sluitMijnCode);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('mijn-code').hidden) sluitMijnCode(); });

decorate();
for (const b of document.querySelectorAll('#patrol-tabs [data-view]')) b.addEventListener('click', () => showView(b.dataset.view));
$('start').addEventListener('click', () => { if (!wachten) startTracking(true); });
$('relogin').addEventListener('click', () => backToLogin('Log opnieuw in met jullie teamcode.'));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  herhaal.vergeet('scherm');
  if (tracking) meld('scherm', 'Het scherm is uit geweest. Tracking was even onderbroken.');
  sync();
});
window.addEventListener('online', () => { renderStatus(); sync(); });
window.addEventListener('offline', renderStatus);

setInterval(() => {
  renderClock();
  renderStatus();
  if (Date.now() - lastSync >= (syncOk ? 25000 : 10000)) sync();
  if (naarFinishAan && Date.now() - nfLaatst >= NF_VERVERS_MS) vernieuwNaarFinish(true);
}, 1000);
resumeIfNeeded();
renderStatus();
sync();
