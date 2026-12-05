// Ronde 2 Taak 13 (F16, K8): tabblad "Chat" op het leidingscherm. Leiding stuurt naar alle leiding, alle patrouilles,
// iedereen, één patrouille of één leiding; ziet alles wat naar hen ging en wat ze zelf stuurden (oudste boven,
// nieuwste vlak boven het invoerveld). Alle tekst via textContent (nooit HTML).
import { getToken } from '../shared/api.js';
import { toonMelding } from '../shared/melding.js';
import { weergaveNaam } from '../shared/stand.js';

export const MAX_TEKST = 500;
const SOORT_LABEL = { 'alle-leiding': 'Alle leiding', 'alle-patrouilles': 'Alle patrouilles', iedereen: 'Iedereen' };

/** Claims uit het eigen token (`cid` = eigen leidingcontact, `name`). */
// UTF-8-veilig (namen met é/ë) en per token één keer gedecodeerd.
let claimsCache = { token: null, claims: {} };
function claims() {
  const token = getToken();
  if (token === claimsCache.token) return claimsCache.claims;
  let c = {};
  try {
    const bin = atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'));
    c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
  } catch { c = {}; }
  claimsCache = { token, claims: c };
  return c;
}
const eigenCid = () => { const c = claims().cid; return Number.isInteger(c) ? c : null; };
const eigenNaam = () => claims().name ?? '';
// Naam én contact-id moeten kloppen (een contact-id kan na wissen bij een ander terechtkomen).
const isVanMij = (m) => m.van.naam === eigenNaam() && (m.van.contactId == null || m.van.contactId === eigenCid());
const aanTekst = (m) => SOORT_LABEL[m.aan.soort] ?? m.aan.naam ?? (m.aan.soort === 'leiding' ? 'Leiding' : 'Patrouille');
const tijd = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * @param {{ section: HTMLElement, isZichtbaar: () => boolean, onOngelezen: (n: number) => void }} els
 */
export function createChat({ section, isZichtbaar, onOngelezen }, hub, apiFetch) {
  section.replaceChildren();
  const kop = document.createElement('h2'); kop.className = 'panel-kop'; kop.textContent = 'Chat';
  const lijst = document.createElement('ol'); lijst.className = 'chat-lijst'; lijst.id = 'chat-lijst';
  lijst.setAttribute('role', 'log'); lijst.setAttribute('aria-live', 'polite'); lijst.setAttribute('aria-label', 'Berichten');
  const leeg = document.createElement('p'); leeg.className = 'ht-muted chat-leeg'; leeg.textContent = 'Nog geen berichten.';

  const form = document.createElement('form'); form.className = 'chat-form'; form.id = 'chat-form'; form.noValidate = true;
  const aanLabel = document.createElement('label'); aanLabel.className = 'ht-veld__label chat-aanlabel'; aanLabel.htmlFor = 'chat-aan'; aanLabel.textContent = 'Naar';
  const aan = document.createElement('select'); aan.id = 'chat-aan'; aan.className = 'ht-invoer chat-aan';
  const tekst = document.createElement('textarea'); tekst.id = 'chat-tekst'; tekst.className = 'ht-invoer chat-tekst';
  tekst.rows = 2; tekst.maxLength = MAX_TEKST; tekst.placeholder = 'Typ een bericht'; tekst.setAttribute('aria-label', 'Bericht');
  const teller = document.createElement('span'); teller.className = 'ht-veld__hulp chat-teller'; teller.id = 'chat-teller';
  const fout = document.createElement('p'); fout.className = 'ht-veld__fout chat-fout'; fout.hidden = true; fout.setAttribute('role', 'alert');
  const stuur = document.createElement('button'); stuur.type = 'submit'; stuur.className = 'ht-btn ht-btn--primair chat-stuur'; stuur.textContent = 'Stuur';
  const rij = document.createElement('div'); rij.className = 'chat-rij'; rij.append(tekst, stuur);
  const aanRij = document.createElement('div'); aanRij.className = 'chat-aanrij'; aanRij.append(aanLabel, aan, teller);
  form.append(aanRij, rij, fout);
  section.append(kop, lijst, leeg, form);

  let hikeId = null;
  let berichten = [];
  let ongelezen = 0;
  let bezig = false;

  const zetTeller = () => { teller.textContent = `${tekst.value.length}/${MAX_TEKST}`; };
  zetTeller();
  tekst.addEventListener('input', () => { zetTeller(); fout.hidden = true; tekst.removeAttribute('aria-invalid'); });

  // Plakt aan de onderkant (nieuwste vlak boven het invoerveld) tot de leiding zelf omhoog scrolt; blijft zo bij
  // het openen/sluiten van het schermtoetsenbord (ResizeObserver).
  let plakOnder = true;
  const naarOnder = () => { lijst.scrollTop = lijst.scrollHeight; };
  lijst.addEventListener('scroll', () => { plakOnder = lijst.scrollHeight - lijst.scrollTop - lijst.clientHeight < 40; });
  if (globalThis.ResizeObserver) new ResizeObserver(() => { if (plakOnder) naarOnder(); }).observe(lijst);

  function render() {
    const onderaan = plakOnder;
    lijst.replaceChildren(...berichten.map((m) => {
      const li = document.createElement('li');
      li.className = `chat-bericht${isVanMij(m) ? ' chat-bericht--eigen' : ''}`;
      const meta = document.createElement('p'); meta.className = 'chat-meta';
      const van = document.createElement('strong'); van.textContent = isVanMij(m) ? 'Jij' : m.van.naam;
      const rest = document.createElement('span'); rest.textContent = ` → ${m.aan.soort === 'patrouille' && m.aan.naam != null ? weergaveNaam({ name: m.aan.naam }, hub.state?.hike) : aanTekst(m)}`;
      const t = document.createElement('time'); t.className = 'chat-tijd ht-num'; t.dateTime = new Date(m.at).toISOString(); t.textContent = tijd(m.at);
      meta.append(van, rest, t);
      const p = document.createElement('p'); p.className = 'chat-tekst-inhoud'; p.textContent = m.tekst;
      li.append(meta, p);
      return li;
    }));
    leeg.hidden = berichten.length > 0;
    if (onderaan || !lijst.dataset.geladen) { lijst.dataset.geladen = '1'; plakOnder = true; naarOnder(); }
  }

  function zetOngelezen(n) { ongelezen = n; onOngelezen(n); }

  async function laadOntvangers() {
    if (hikeId == null) return;
    try {
      const r = await apiFetch(`/api/hikes/${hikeId}/messages/ontvangers`);
      const gekozen = aan.value;
      aan.replaceChildren();
      const opt = (value, label) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; };
      aan.append(opt('alle-leiding', 'Alle leiding'), opt('alle-patrouilles', 'Alle patrouilles'), opt('iedereen', 'Iedereen'));
      if (r.patrouilles.length) {
        const g = document.createElement('optgroup'); g.label = 'Eén patrouille';
        g.append(...r.patrouilles.map((t) => opt(`patrouille:${t.id}`, weergaveNaam(t, hub.state?.hike)))); aan.append(g);
      }
      if (r.leiding.length) {
        const g = document.createElement('optgroup'); g.label = 'Eén leiding';
        g.append(...r.leiding.map((l) => opt(`leiding:${l.id}`, l.naam))); aan.append(g);
      }
      if ([...aan.options].some((o) => o.value === gekozen)) aan.value = gekozen;
    } catch (e) { console.error(e); }
  }

  async function laadBerichten() {
    if (hikeId == null) { berichten = []; render(); return; }
    const id = hikeId;
    try {
      const r = await apiFetch(`/api/hikes/${id}/messages`);
      if (id !== hikeId) return;
      berichten = r.berichten;
      render();
    } catch (e) { console.error(e); }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (bezig || hikeId == null) return;
    const inhoud = tekst.value.trim();
    if (!inhoud) { fout.textContent = 'Schrijf eerst een bericht.'; fout.hidden = false; tekst.setAttribute('aria-invalid', 'true'); tekst.focus(); return; }
    const [soort, id] = aan.value.split(':');
    bezig = true; stuur.disabled = true;
    try {
      const m = await apiFetch(`/api/hikes/${hikeId}/messages`, { method: 'POST', body: { aan: { soort, ...(id ? { id: Number(id) } : {}) }, tekst: inhoud } });
      voegToe(m);
      tekst.value = ''; zetTeller();
      plakOnder = true; naarOnder();
      tekst.focus();
    } catch (err) {
      fout.textContent = err.message || 'Versturen lukte niet. Probeer het opnieuw.'; fout.hidden = false;
      if (err.status === 400 && /leiding|patrouille/i.test(err.message)) laadOntvangers();
    } finally { bezig = false; stuur.disabled = false; }
  });

  function voegToe(m) {
    if (berichten.some((x) => x.id === m.id)) return false;
    berichten.push(m); berichten.sort((a, b) => a.at - b.at || a.id - b.id);
    render();
    return true;
  }

  hub.on('live', (st) => {
    const nieuw = st?.hike.id ?? null;
    if (nieuw !== hikeId) { hikeId = nieuw; berichten = []; delete lijst.dataset.geladen; zetOngelezen(0); }
    laadBerichten(); laadOntvangers();
  });
  hub.on('bericht', (m) => {
    if (m.hikeId !== hikeId) return;
    if (!voegToe(m) || isVanMij(m)) return;
    toonMelding({ tekst: `Bericht van ${m.van.naam}: ${m.tekst}`, soort: 'info' });
    if (!isZichtbaar()) zetOngelezen(ongelezen + 1);
  });
  // Nieuwe leiding ingelogd of contact aangevuld: lijst "Eén leiding" bijwerken.
  hub.on('contact', (m) => { if (m.kind === 'leiding') laadOntvangers(); });

  return {
    /** Tabblad Chat geopend: teller weg, lijst naar onderen, ontvangers vers. */
    geopend() { zetOngelezen(0); plakOnder = true; requestAnimationFrame(naarOnder); laadOntvangers(); },
  };
}
