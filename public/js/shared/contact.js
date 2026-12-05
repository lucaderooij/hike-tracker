// Naam + telefoon op dit toestel (Uitbreiding Taak 8): onthouden voor de login en aanvullen voor oude sessies.
import { apiFetch, setToken, reconnectSockets } from './api.js';
import { toonMelding } from './melding.js';
import { icon } from './icons.js';

const KEY = 'ht_contact';

/** { name, phone } zoals op dit toestel bewaard (beide strings, mogelijk leeg). */
export function loadContact() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { name: typeof c.name === 'string' ? c.name : '', phone: typeof c.phone === 'string' ? c.phone : '' };
  } catch { return { name: '', phone: '' }; }
}
export function saveContact({ name, phone }) {
  try { localStorage.setItem(KEY, JSON.stringify({ name, phone })); } catch { /* privemodus */ }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Toont een korte kaart "Vul je gegevens aan" in `host` als het token nog geen contact heeft
 * (oude sessie). Tracking loopt gewoon door; nooit uitloggen. "Later" maakt er een pil "Wie ben jij?" van op dezelfde plek
 * (ronde 3 Taak 7); tik op de pil opent de vraag weer met de ingevulde waarden. Na herladen eerst weer de volledige vraag.
 * Geeft true als /me lukte (de controle is gedaan), anders false (later opnieuw proberen).
 */
export async function promptContactIfMissing(host) {
  if (!host) return true;
  let me;
  try { me = await apiFetch('/api/auth/me'); } catch { return false; }
  if (!me || me.contact) return true;
  const saved = loadContact();
  host.innerHTML = `
    <form class="ht-kaart contact-kaart" novalidate>
      <h2 class="ht-kaart__titel">Wie ben jij?</h2>
      <p class="ht-muted contact-kaart__uitleg">Zo kan de leiding je bellen als dat nodig is.</p>
      <div class="ht-veld">
        <label class="ht-veld__label" for="contact-naam">Jouw naam</label>
        <input id="contact-naam" class="ht-invoer" name="name" maxlength="60" autocomplete="name" required value="${esc(saved.name || (me.role === 'leiding' ? me.name : ''))}">
      </div>
      <div class="ht-veld">
        <label class="ht-veld__label" for="contact-tel">Telefoonnummer</label>
        <input id="contact-tel" class="ht-invoer" name="phone" type="tel" inputmode="tel" autocomplete="tel" required value="${esc(saved.phone)}">
      </div>
      <p class="ht-veld__fout contact-kaart__fout" role="alert" hidden></p>
      <div class="contact-kaart__knoppen">
        <button type="button" class="ht-btn ht-btn--secundair contact-kaart__later">Later</button>
        <button type="submit" class="ht-btn ht-btn--primair">Opslaan</button>
      </div>
    </form>
    <button type="button" class="ht-pil contact-pil" aria-label="Wie ben jij? Vul je naam en telefoonnummer in" hidden>${icon('persoon')}<span>Wie ben jij?</span></button>`;
  host.hidden = false;
  const form = host.querySelector('form');
  const err = form.querySelector('.contact-kaart__fout');
  const pil = host.querySelector('.contact-pil');
  form.querySelector('.contact-kaart__later').addEventListener('click', () => {
    form.hidden = true; pil.hidden = false; pil.focus();
  });
  pil.addEventListener('click', () => {
    pil.hidden = true; form.hidden = false;
    const leeg = [form.elements.name, form.elements.phone].find((el) => !el.value.trim());
    (leeg || form.elements.name).focus();
  });
  form.addEventListener('input', () => { err.hidden = true; });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const name = form.elements.name.value.trim();
    const phone = form.elements.phone.value.trim();
    err.hidden = true; btn.disabled = true;
    try {
      const data = await apiFetch('/api/auth/contact', { method: 'POST', body: { name, phone } });
      setToken(data.token);
      reconnectSockets(); // Taak 13: eigen room leiding:<contactId> direct
      saveContact({ name, phone });
      host.innerHTML = ''; host.hidden = true;
    } catch (e) {
      // Veldfout blijft tot er iets verandert (K3); geen verbinding → melding met kruisje.
      if (e.status) { err.textContent = e.message; err.hidden = false; }
      else toonMelding({ tekst: 'Geen verbinding met de server', soort: 'fout', duurMs: 30000 });
    } finally { btn.disabled = false; }
  });
  return true;
}
