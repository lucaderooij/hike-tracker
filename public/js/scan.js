// Ronde 5 Taak 3 (I2–I4, P1–P5): scanpagina voor de QR-codes bij start en finish (/scan?h=…&s=…&k=…).
// Bovenaan pure helpers (ook in Node te importeren, zie test/scan.page.test.js); de pagina zelf start alleen als #scan-app bestaat.
// Alleen start- en finishcodes (geen controle van de gelopen route).

export const SOORTEN = ['start', 'finish', 'startfinish', 'wissel', 'team', 'post'];
const geheel = (v) => (v != null && /^\d+$/.test(v) ? Number(v) : null);

/** Leest de scanlink. Ontbreekt iets of is het ongeldig, dan null. */
export function leesScanUrl(search) {
  const p = new URLSearchParams(search ?? '');
  const h = geheel(p.get('h')), s = p.get('s'), k = p.get('k');
  if (!h || !SOORTEN.includes(s) || !k) return null;
  const t = geheel(p.get('t')), team = geheel(p.get('team'));
  if (s === 'wissel' && t == null) return null;
  if (s === 'team' && !team) return null;
  const cp = geheel(p.get('cp')); // Ronde 6 Taak 5: code van een post
  if (s === 'post' && !cp) return null;
  return { h, s, k, t: s === 'wissel' ? t : null, team: s === 'team' ? team : null, ...(s === 'post' ? { cp } : {}) };
}

const twee = (n) => String(n).padStart(2, '0');
/** Epoch-ms → "10:02" (lokale tijd). */
export const uurMinuut = (ts) => { const d = new Date(ts); return `${twee(d.getHours())}:${twee(d.getMinutes())}`; };
/** Duur in ms → "2:45" (uren:minuten, naar beneden afgerond). */
export const urenMinuten = (ms) => { const m = Math.floor(Math.max(0, ms) / 60_000); return `${Math.floor(m / 60)}:${twee(m % 60)}`; };

/** Vaste tekst per resultaat van POST /api/scan. */
export function uitkomstTekst(resultaat, { at, totaalMs, minuten, tekst } = {}) {
  switch (resultaat) {
    case 'post_pauze': case 'post_al_pauze': case 'post_bezocht': case 'post_niet_gestart': return tekst ?? 'De scan is verwerkt.'; // Ronde 6 Taak 5
    case 'gestart': return `Gestart om ${uurMinuut(at)}`;
    case 'gefinisht': return `Gefinisht om ${uurMinuut(at)}. Jullie tijd: ${urenMinuten(totaalMs ?? 0)}`;
    case 'te_vroeg': return `De finish telt pas na ${minuten} min.`;
    case 'al_gestart': return 'De klok liep al.';
    case 'niet_gestart': return 'De klok is nog niet gestart. Scan eerst de startcode.';
    case 'al_gefinisht': return 'Jullie zijn al gefinisht.';
    case 'finish_via_leiding': return 'Deze code finisht niet. De leiding finisht jullie.';
    default: return 'De scan is verwerkt.';
  }
}

/** Klokbron voor de leiding: "Gestart: 10:02 (QR-scan)" / "(GPS)" / "(leiding: Naam)"; zonder tijd leeg. */
export function klokBronTekst(wat, at, by) {
  if (at == null) return '';
  const bron = by === 'qr' ? 'QR-scan' : by === 'auto' ? 'GPS' : by ? `leiding: ${by}` : '';
  return `${wat}: ${uurMinuut(at)}${bron ? ` (${bron})` : ''}`;
}

/** Sessie uit een token (payload vóór de punt, base64url); null als er geen geldig token is. */
export function sessieUitToken(token) {
  try {
    const p = JSON.parse(atob(String(token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return p && typeof p.role === 'string' ? { role: p.role, hikeId: p.hikeId ?? null } : null;
  } catch { return null; }
}

/**
 * Eerste stap van de scanpagina. 'vraag' (leiding met een team-code), 'login-leiding' (team-code zonder leiding),
 * 'login-team' (teamtoken van een andere hike: eerst opnieuw inloggen) of 'scan'.
 */
export function beginStap(link, sessie) {
  if (link.s === 'team') return sessie?.role === 'leiding' ? 'vraag' : sessie?.role === 'team' ? 'scan' : 'login-leiding';
  if (sessie?.role === 'team' && sessie.hikeId !== link.h) return 'login-team';
  return 'scan';
}

/** Moet de pagina een locatie vragen? Alleen niet als bekend is dat de GPS-controle uit staat ('0'); onbekend telt als aan. */
export const vraagLocatie = (bekend) => bekend !== '0';

/** Voorstel minimale looptijd; gelijk aan server/logic/qr.js (pariteitstest). */
export function voorstelMinuten(routeLengthM) {
  const min = ((Number(routeLengthM) || 0) / 4000) * 60 * 0.6;
  return Math.max(5, Math.ceil(min / 5 - 1e-9) * 5);
}

/* ---------------- pagina ---------------- */
if (typeof document !== 'undefined' && document.getElementById('scan-app')) startPagina();

async function startPagina() {
  const { apiFetch, getToken, setToken } = await import('./shared/api.js');
  const { loadContact, saveContact } = await import('./shared/contact.js');
  const { decorate } = await import('./shared/ui.js');
  decorate();
  const $ = (id) => document.getElementById(id);
  const stappen = ['scan-bezig', 'scan-vraag', 'scan-login', 'scan-login-leiding', 'scan-uitkomst'];
  const toon = (id) => { for (const s of stappen) $(s).hidden = s !== id; };
  const GPS_KEY = (h) => `ht_scan_gps_${h}`;
  const rol = () => sessieUitToken(getToken())?.role ?? null;

  function uitkomst(tekst, { goed = false, sub = '', leiding = false, opnieuw = false } = {}) {
    $('scan-uitkomst-tekst').textContent = tekst;
    $('scan-uitkomst').dataset.soort = goed ? 'goed' : 'let-op';
    $('scan-uitkomst-sub').textContent = sub;
    $('scan-uitkomst-sub').hidden = !sub;
    $('scan-naar').href = leiding ? '/leiding.html' : '/patrol.html';
    $('scan-naar').textContent = leiding ? 'Naar de live kaart' : 'Naar de patrouille-app';
    $('scan-opnieuw').hidden = !opnieuw;
    toon('scan-uitkomst');
    $('scan-uitkomst-tekst').focus();
  }

  const p = leesScanUrl(location.search);
  if (!p) { uitkomst('Deze link is niet compleet. Scan de code opnieuw.'); return; }

  const gpsBekend = () => { try { return vraagLocatie(localStorage.getItem(GPS_KEY(p.h))); } catch { return true; } };
  const onthoudGps = (aan) => { try { localStorage.setItem(GPS_KEY(p.h), aan ? '1' : '0'); } catch { /* privemodus */ } };
  /** Eén locatie (tenzij bekend is dat de GPS-controle uit staat); mislukt het, dan zonder locatie verder. */
  const locatie = () => new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    $('scan-bezig-tekst').textContent = 'Locatie bepalen…';
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      () => resolve(null), { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
  });

  let teamNaam = null, pogingNaLogin = false;
  async function scan() {
    toon('scan-bezig');
    const plek = gpsBekend() ? await locatie() : null;
    $('scan-bezig-tekst').textContent = 'Scan versturen…';
    const body = { h: p.h, s: p.s, k: p.k, ...(p.t != null ? { t: p.t } : {}), ...(p.team != null ? { team: p.team } : {}), ...(p.cp != null ? { cp: p.cp } : {}), ...(plek ?? {}) };
    const leiding = rol() === 'leiding';
    try {
      const r = await apiFetch('/api/scan', { method: 'POST', body, timeoutMs: 15_000 });
      onthoudGps(!!r.gpsControle);
      const minuten = Number(/(\d+) min/.exec(r.tekst ?? '')?.[1]) || null;
      const goed = ['gestart', 'gefinisht', 'post_pauze', 'post_al_pauze', 'post_bezocht', 'post_niet_gestart'].includes(r.resultaat);
      const tekst = uitkomstTekst(r.resultaat, { at: r.at, totaalMs: r.klok?.elapsedMs, minuten, tekst: r.tekst });
      uitkomst(leiding ? tekst.replace('Jullie tijd', 'Tijd') : tekst, {
        goed, leiding, sub: teamNaam ? `Patrouille ${teamNaam}` : '' });
    } catch (e) {
      if (e.status === 401 && !pogingNaLogin) {
        onthoudGps(!!e.data?.gpsControle);
        toonLogin(p.s === 'team' ? 'leiding' : 'team');
        return;
      }
      if (!e.status) { uitkomst('Geen verbinding. Probeer het opnieuw.', { opnieuw: true, leiding }); return; }
      // Een wisselende code is maar kort geldig: zeg wat de patrouille dan moet doen.
      const sub = p.s === 'wissel' && e.status === 403 ? 'De finish-code wisselt elke 30 seconden. Scan de code bij de leiding opnieuw.' : '';
      uitkomst(e.message, { leiding, sub });
    }
  }

  function toonLogin(soort) {
    const c = loadContact();
    if (soort === 'leiding') {
      $('lleiding-naam').value ||= c.name; $('lleiding-tel').value ||= c.phone;
      toon('scan-login-leiding'); $('lleiding-code').focus();
      return;
    }
    $('login-naam').value ||= c.name; $('login-tel').value ||= c.phone;
    toon('scan-login'); $('login-code').focus();
  }

  $('scan-opnieuw').addEventListener('click', scan);
  $('scan-login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fout = $('login-fout'); fout.hidden = true;
    const knop = ev.submitter ?? ev.target.querySelector('button[type="submit"]'); knop.disabled = true;
    const code = $('login-code').value.trim().toUpperCase(), name = $('login-naam').value.trim(), phone = $('login-tel').value.trim();
    try {
      if (!code) throw Object.assign(new Error('Vul de patrouillecode in'), { status: 400 });
      const d = await apiFetch('/api/auth/team', { method: 'POST', body: { code, name, phone } });
      setToken(d.token); saveContact({ name, phone });
      pogingNaLogin = true; // precies één keer opnieuw
      await scan();
    } catch (e) {
      fout.textContent = e.status ? e.message : 'Geen verbinding. Probeer het opnieuw.'; fout.hidden = false;
    } finally { knop.disabled = false; }
  });

  // Leiding logt hier in (eigen browser zonder token, bv. de camera-app op iOS); daarna de vraag en één scan.
  $('scan-login-leiding-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fout = $('lleiding-fout'); fout.hidden = true;
    const knop = ev.submitter ?? ev.target.querySelector('button[type="submit"]'); knop.disabled = true;
    const code = $('lleiding-code').value, name = $('lleiding-naam').value.trim(), phone = $('lleiding-tel').value.trim();
    try {
      if (!code) throw Object.assign(new Error('Vul de leidingcode in'), { status: 400 });
      const d = await apiFetch('/api/auth/leiding', { method: 'POST', body: { code, name, phone } });
      setToken(d.token); saveContact({ name, phone });
      pogingNaLogin = true; // de scan na de vraag is de enige nieuwe poging
      gevraagd = false; // na een 401 in de vraag: Ja moet weer werken
      await toonVraag();
    } catch (e) {
      fout.textContent = e.status ? e.message : 'Geen verbinding. Probeer het opnieuw.'; fout.hidden = false;
    } finally { knop.disabled = false; }
  });

  // Leiding scant de code van een patrouille: eerst vragen.
  async function toonVraag() {
    try {
      const d = await apiFetch(`/api/hikes/${p.h}`);
      teamNaam = d.teams?.find((t) => t.id === p.team)?.name ?? null;
    } catch { /* naam onbekend: vraag zonder naam */ }
    $('scan-vraag-tekst').textContent = teamNaam ? `Patrouille ${teamNaam} finishen?` : 'Deze patrouille finishen?';
    toon('scan-vraag');
  }
  let gevraagd = false;
  $('scan-ja').addEventListener('click', () => { if (!gevraagd) { gevraagd = true; scan(); } });
  $('scan-nee').addEventListener('click', () => { location.href = '/leiding.html'; });

  const stap = beginStap(p, sessieUitToken(getToken()));
  if (stap === 'vraag') toonVraag();
  else if (stap === 'login-leiding') toonLogin('leiding');
  else if (stap === 'login-team') toonLogin('team'); // teamtoken van een andere hike: eerst opnieuw inloggen
  else scan();
}
