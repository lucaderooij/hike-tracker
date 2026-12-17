import { apiFetch, setToken, getToken } from './shared/api.js';
import { decorate } from './shared/ui.js';
import { loadContact, saveContact } from './shared/contact.js';
import { toonMelding } from './shared/melding.js';
import { initInstalleer } from './shared/installeer.js';

decorate();
initInstalleer({ blok: document.getElementById('installeer'), knop: document.getElementById('installeer-knop'), ios: document.getElementById('installeer-ios') });

const tabs = document.querySelectorAll('[role="tab"]');
const panels = { patrouille: document.getElementById('panel-patrouille'), leiding: document.getElementById('panel-leiding') };

function selectTab(name) {
  tabs.forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  Object.entries(panels).forEach(([k, p]) => { p.hidden = k !== name; });
}
tabs.forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.tab)));
// Pijltjes/Home/End wisselen tussen de tabs (WAI-ARIA tabs-patroon).
const tabList = [...tabs];
tabList.forEach((t, i) => t.addEventListener('keydown', (ev) => {
  const n = tabList.length;
  const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[ev.key];
  if (to === undefined || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  ev.preventDefault();
  selectTab(tabList[to].dataset.tab);
  tabList[to].focus();
}));

/** Veldfout (K3-uitzondering): blijft staan tot er in het formulier iets verandert. */
function showError(el, msg) { el.textContent = msg; el.hidden = !msg; }
for (const id of ['form-patrouille', 'form-leiding']) {
  const f = document.getElementById(id);
  f?.addEventListener('input', () => { const e = f.querySelector('.ht-veld__fout'); if (e) showError(e, ''); });
}

async function submit(form, errEl, run) {
  const btn = form.querySelector('button[type="submit"]');
  showError(errEl, '');
  btn.disabled = true;
  try { await run(); } catch (e) {
    // Fout over wat je invulde → bij het veld; geen verbinding → melding met kruisje (30 s).
    if (e.status) showError(errEl, e.message);
    else toonMelding({ tekst: 'Geen verbinding met de server', soort: 'fout', duurMs: 30000 });
  } finally { btn.disabled = false; }
}

const teamForm = document.getElementById('form-patrouille');
const teamErr = document.getElementById('error-patrouille');
const teamCode = document.getElementById('teamcode');
const teamName = document.getElementById('team-naam');
const teamPhone = document.getElementById('team-tel');
// Naam + telefoon worden op dit toestel onthouden (Uitbreiding Taak 8).
const known = loadContact();
teamName.value = known.name; teamPhone.value = known.phone;
document.getElementById('naam').value = known.name;
document.getElementById('leiding-tel').value = known.phone;
teamForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  submit(teamForm, teamErr, async () => {
    const code = teamCode.value.trim().toUpperCase();
    if (!code) throw Object.assign(new Error('Vul de teamcode in'), { status: 400 });
    const name = teamName.value.trim();
    const phone = teamPhone.value.trim();
    const data = await apiFetch('/api/auth/team', { method: 'POST', body: { code, name, phone } });
    saveContact({ name, phone });
    setToken(data.token);
    location.href = '/patrol.html';
  });
});

const leidingForm = document.getElementById('form-leiding');
const leidingErr = document.getElementById('error-leiding');
leidingForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  submit(leidingForm, leidingErr, async () => {
    const code = document.getElementById('leidingcode').value;
    const name = document.getElementById('naam').value.trim();
    const phone = document.getElementById('leiding-tel').value.trim();
    const data = await apiFetch('/api/auth/leiding', { method: 'POST', body: { code, name, phone } });
    saveContact({ name, phone });
    setToken(data.token);
    location.href = '/leiding.html';
  });
});

const TARGET = { team: '/patrol.html', leiding: '/leiding.html' };
const preset = (new URLSearchParams(location.search).get('code') || '').trim().toUpperCase();

// QR-link: direct inloggen alleen als naam + telefoon op dit toestel al bekend zijn; anders eerst invullen.
function loginWithPreset() {
  selectTab('patrouille');
  teamCode.value = preset;
  if (teamName.value.trim() && teamPhone.value.trim()) teamForm.requestSubmit();
  else (teamName.value.trim() ? teamPhone : teamName).focus();
}

// Sessie blijft bewaard: geldige token -> direct door. Met ?code= altijd opnieuw inloggen
// met die code (/me kent de code niet; zelfde team houdt dezelfde identiteit/buffer).
async function resume() {
  if (!preset && getToken()) {
    try {
      const me = await apiFetch('/api/auth/me');
      if (TARGET[me.role]) { location.replace(TARGET[me.role]); return; }
    } catch (e) {
      // Ronde 2 Taak 9: aangemeld bij een hike die nog niet begonnen is → patrouillescherm wacht.
      if (e.status === 403 && e.data?.wachten) { location.replace('/patrol.html'); return; }
      if (e.status === 401 || e.status === 403) setToken(null);
    }
  }
  if (preset) loginWithPreset();
}
resume();

// Melding van het patrouillescherm (bijv. token ingetrokken).
try {
  const msg = sessionStorage.getItem('ht_login_msg');
  if (msg) { sessionStorage.removeItem('ht_login_msg'); toonMelding({ tekst: msg, soort: 'info', duurMs: 30000 }); }
} catch { /* negeren */ }
