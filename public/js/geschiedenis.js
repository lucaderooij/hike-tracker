import { apiFetch, getToken } from './shared/api.js';
import { formatDuration } from './shared/format.js';

const $ = (id) => document.getElementById(id);
export const STATUS = { concept: 'Concept', active: 'Actief', finished: 'Afgerond' };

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
    $('msg').textContent = e.message; $('msg').hidden = false; $('msg').classList.add('error'); return;
  }
  // Nieuwste eerst (datum, dan id); server sorteert al zo, hier nogmaals voor de zekerheid.
  hikes.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || (b.createdAt ?? b.id) - (a.createdAt ?? a.id));
  $('empty').hidden = hikes.length > 0;
  const ul = $('hikes'); ul.replaceChildren();
  for (const h of hikes) {
    const li = document.createElement('li');
    const a = document.createElement('a'); a.href = `/hike.html?id=${encodeURIComponent(h.id)}`;
    const meta = document.createElement('div'); meta.className = 'hist-meta';
    meta.append(span('', formatDate(h.date)), span(`status-badge ${h.status}`, STATUS[h.status] ?? h.status),
      span('', `${h.teamCount} ${h.teamCount === 1 ? 'team' : 'teams'}`),
      span('', h.fastest ? `Snelste: ${h.fastest.teamName} (${formatDuration(h.fastest.totalMs)})` : 'Snelste: —'));
    a.append(span('hist-name', h.name), meta);
    li.append(a); ul.append(li);
  }
}

if (!getToken()) toLogin(); else load();
