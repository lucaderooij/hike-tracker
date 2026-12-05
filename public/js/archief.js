import { apiFetch, getToken } from './shared/api.js';
import { formatDuration } from './shared/format.js';
import { decorate } from './shared/ui.js';
import { maakMenu } from './shared/menu.js';
import { toonMelding } from './shared/melding.js';

maakMenu(document.querySelector('.bh-balk'), { actief: 'archief' });

const $ = (id) => document.getElementById(id);
export const STATUS = { concept: 'Concept', active: 'Actief', finished: 'Afgerond' };
const STATUS_CHIP = { concept: 'ht-chip--let-op', active: 'ht-chip--goed ht-chip--dot', finished: 'ht-chip--info' };

function toLogin() {
  try { sessionStorage.setItem('ht_login_msg', 'Log in als leiding.'); } catch { /* negeren */ }
  location.href = '/';
}

function formatDate(d) {
  if (!d) return 'Geen datum';
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}

function span(cls, txt) { const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = txt; return s; }

async function load() {
  let hikes;
  try { hikes = await apiFetch('/api/hikes'); } catch (e) {
    if (e.status === 401 || e.status === 403) return toLogin();
    toonMelding({ tekst: e.message, soort: 'fout' }); return;
  }
  // Ronde 2 Taak 8: het archief toont alleen afgeronde hikes.
  hikes = hikes.filter((h) => h.status === 'finished');
  // Nieuwste eerst (datum, dan id); server sorteert al zo, hier nogmaals voor de zekerheid.
  hikes.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || b.id - a.id);
  $('empty').hidden = hikes.length > 0;
  const ul = $('hikes'); ul.replaceChildren();
  for (const h of hikes) {
    const li = document.createElement('li');
    const a = document.createElement('a'); a.href = `/hike.html?id=${encodeURIComponent(h.id)}`; a.className = 'ht-hikekaart';
    const beeld = document.createElement('div'); beeld.className = 'ht-hikekaart__beeld'; beeld.dataset.bos = 'klein';
    const tekst = document.createElement('div'); tekst.className = 'ht-hikekaart__tekst';
    const naam = document.createElement('h3'); naam.className = 'ht-hikekaart__naam'; naam.textContent = h.name;
    const meta = document.createElement('div'); meta.className = 'ht-hikekaart__meta';
    meta.append(span('', formatDate(h.date)), span(`ht-chip ${STATUS_CHIP[h.status] ?? 'ht-chip--rust'}`, STATUS[h.status] ?? h.status));
    const extra = document.createElement('div'); extra.className = 'ht-hikekaart__meta';
    extra.append(span('', `${h.teamCount} ${h.teamCount === 1 ? 'team' : 'teams'}`),
      span('', h.fastest ? `Snelste: ${h.fastest.teamName} (${formatDuration(h.fastest.totalMs)})` : 'Snelste: —'));
    tekst.append(naam, meta, extra);
    a.append(beeld, tekst);
    li.append(a); ul.append(li);
  }
  decorate(ul);
}

if (!getToken()) toLogin(); else load();
decorate();
