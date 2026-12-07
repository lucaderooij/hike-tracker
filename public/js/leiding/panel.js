// Leiding-zijpaneel (Task 21): teamkaarten, klokknoppen, klassement met correcties en meldingen.
// Alle door gebruikers ingevoerde tekst (teamnamen, redenen) via textContent.
import { TEAM_LETTER } from '../shared/colors.js';
import { icon } from '../shared/icons.js';
import { toonMelding, meldingDuur, zetMeldingDuur, DUUR_KEUZES } from '../shared/melding.js';
import { formatAgo, formatDuration, formatTime, formatDistance } from '../shared/format.js';
import { sorteerTeams, plaatsen } from './volgorde.js';
import { letOpReden } from '../shared/telefoonCheck.js';
import { isWedstrijd, pastBijNummer, weergaveNaam } from '../shared/stand.js';
import { klokBronTekst } from '../scan.js';
import { bronLabel } from '../shared/bron.js';
import { bedienTekst } from './postscherm.js';
import { pauzeBijPostenTekst } from '../hike/logTekst.js';
import { groepeerMeldingen, meldingVolgorde, zetMeldingVolgorde, VOLGORDES, maakPiepRem } from '../shared/meldingVolgorde.js';

/** Ronde 6 Taak 7: tekst van de melding "lang op pauze bij een post"; de server stuurt hem live mee, na herladen opnieuw. */
export const postPauzeAlertTekst = (a, postPauze) => a.tekst
  ?? `Patrouille ${a.teamName ?? '?'} staat al 30 minuten op pauze bij post ${postPauze?.postLabel ?? '?'}`;
/** Ronde 6 Taak 7: label op de teamkaart, bv. "Pauze bij post Molen"; leeg zonder postpauze. */
/**
 * Fixronde 1 (Q4): knop "Pauze aan bij post X" op de teamkaart als de patrouille "Nu hier" is bij een post met pauze,
 * start door leiding aan, klok loopt en nog geen pauze. → { tekst, grijs, uitleg } of null.
 */
export function pauzeAanKnop(t, checkpoints) {
  const h = t?.postHier;
  if (!h || h.pauze || t.postPauze || t.clock?.status !== 'running') return null;
  const inst = (checkpoints ?? []).find((c) => c.id === h.checkpointId)?.postInstellingen;
  if (!inst?.pauze || inst.start?.leiding === false) return null;
  return { tekst: `Pauze aan bij post ${h.postLabel}`, grijs: !!h.bedienen && !h.bedienen.ok, uitleg: bedienTekst(h.bedienen) };
}
/** Ronde 6 Taak 8 (Q6 beveiliging 5): label op de teamkaart, bv. "Wacht op post Knopen"; leeg zonder wachten. */
export const wachtOpPostLabel = (w) => (w ? `Wacht op post ${w.postLabel ?? '?'}` : '');
export const postPauzeLabel = (pp) => (pp ? `Pauze bij post ${pp.postLabel ?? pp.postNaam ?? '?'}` : '');

// Ronde 2 Taak 12: namen van de power-ups (zelfde als server/logic/powerups.js).
export const POWERUP_NAMEN = { opRoute: 'Zit ik goed?', welkKruispunt: 'Bij welk kruispunt ben ik?', terugNaarLaatste: 'Breng mij terug' };
/** Eén regel per team: "Power-ups: Zit ik goed? (+5 min, 14:02) · …"; leeg als er niets gekocht is. */
export function powerupRegel(lijst, tijd = formatTime) {
  if (!lijst?.length) return '';
  return `Power-ups: ${lijst.map((p) => `${p.naam ?? POWERUP_NAMEN[p.soort] ?? p.soort} (${p.strafMin ? `+${p.strafMin} min` : 'gratis'}, ${tijd(p.at)})`).join(' · ')}`;
}

const CLOCK_LABELS = { not_started: 'Nog niet gestart', running: 'Loopt', paused: 'Gepauzeerd', finished: 'Gefinisht' };
const distM = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
const CLOCK_CHIP = { not_started: 'ht-chip--rust', running: 'ht-chip--goed ht-chip--dot', paused: 'ht-chip--let-op ht-chip--dot', finished: 'ht-chip--info' };
const ALL_DONE = { start: 'Gestart', pause: 'Gepauzeerd', resume: 'Hervat', stop: 'Gestopt', undo_stop: 'Hersteld' };
const ALL_NONE = { start: 'Niets gestart', pause: 'Niets gepauzeerd', resume: 'Niets hervat', stop: 'Niets gestopt', undo_stop: 'Niets hersteld' };
/** Melding na een alle-actie: "Gestart: Rood, Geel · al bezig: Blauw". */
export function allClockText(action, r, nameOf) {
  // fix 1 (wedstrijdmodus): meer dan 6 patrouilles → samenvatten ("100 patrouilles gestart"; overgeslagen: aantal + max. 3 nummers).
  if ((r.applied?.length ?? 0) + (r.skipped?.length ?? 0) > 6) {
    const kort = (ids) => `${ids.length} (${ids.slice(0, 3).map(nameOf).join(', ')}${ids.length > 3 ? ', …' : ''})`;
    const n = r.applied?.length ?? 0;
    const parts = [n ? `${n} ${n === 1 ? 'patrouille' : 'patrouilles'} ${ALL_DONE[action].toLowerCase()}` : ALL_NONE[action]];
    const per = new Map();
    for (const x of r.skipped ?? []) per.set(x.reason, [...(per.get(x.reason) ?? []), x.teamId]);
    for (const [reason, ids] of per) parts.push(`${reason}: ${kort(ids)}`);
    return parts.join(' · ');
  }
  const names = (ids) => ids.map(nameOf).join(', ');
  const label = (id) => (r.restored?.[id] ? `${nameOf(id)} (${r.restored[id] === 'paused' ? 'gepauzeerd' : 'loopt'})` : nameOf(id));
  const parts = [r.applied?.length ? `${ALL_DONE[action]}: ${r.applied.map(label).join(', ')}` : ALL_NONE[action]];
  const byReason = new Map();
  for (const s of r.skipped ?? []) byReason.set(s.reason, [...(byReason.get(s.reason) ?? []), s.teamId]);
  for (const [reason, ids] of byReason) parts.push(`${reason}: ${names(ids)}`);
  return parts.join(' · ');
}
const BTN_ICON = { start: 'play', pause: 'pauze', resume: 'play', stop: 'vlag' };
const teamClass = (color) => `ht-team${TEAM_LETTER[color] ? ` ht-team--${color}` : ''}`;
/** Teamschijf: kleur altijd samen met letter (en naam ernaast). */
const disc = (color, small = false, tekst = null) => {
  const d = document.createElement('span');
  d.className = `ht-schijf${small ? ' ht-schijf--s' : ''} ${teamClass(color)}`;
  d.setAttribute('aria-hidden', 'true');
  d.textContent = tekst ?? TEAM_LETTER[color] ?? 'L';
  return d;
};
/** Knop met optioneel icoon; label als tekst zodat het icoon blijft staan. */
const iconBtn = (cls, label, iconName, props = {}) => {
  const b = el('button', { type: 'button', class: cls, ...props });
  if (iconName) b.insertAdjacentHTML('afterbegin', icon(iconName));
  b.append(label);
  return b;
};

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...children.filter((c) => c != null));
  return e;
}

/** Geldige klokacties per status (zelfde regels als server canApply; alleen voor knoppen). */
export function validActions(status) {
  return {
    start: status === 'not_started',
    pause: status === 'running',
    resume: status === 'paused' || status === 'finished',
    stop: status === 'running' || status === 'paused',
  };
}

function signed(ms) {
  const s = Math.round(Math.abs(ms) / 1000);
  return `${ms < 0 ? '−' : '+'}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 'mm:ss' of 'm' -> seconden; null bij ongeldige invoer. */
export function parseMmSs(str) {
  const m = /^\s*([+\-−]?)\s*(\d{1,4})(?::([0-5]?\d))?\s*$/.exec(str ?? '');
  if (!m) return null;
  const v = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return { secs: v, sign: m[1] === '' ? null : (m[1] === '+' ? 1 : -1) };
}

const SOUND_KEY = 'ht_geluid'; // voorkeur geluidsknop: 'aan' | 'uit'

/**
 * @param {{teams: HTMLElement, alerts: HTMLElement, soundBtn: HTMLElement}} els
 * @param hub  event-hub uit main.js
 * @param api  apiFetch
 */
export function createPanel(els, hub, api) {
  const clockAt = new Map(); // teamId -> ontvangsttijd van team.clock (lokaal)
  const cards = new Map();   // teamId -> refs
  const forms = new Map();   // teamId -> correctieformulier (hergebruikt, focus blijft)
  const dirty = new Set();
  let rankingRefs = [];
  let alerts = [];           // open meldingen {id, teamId, teamName, color, kind, minutes, createdAt}
  let scanMeldingen = [];    // Ronde 5 Taak 3: scans met een melding (afstand/te_vroeg), nog niet gezien; id 'scan-<id>'
  const alleMeldingen = () => [...alerts, ...scanMeldingen];
  let audio = null;
  let soundOn = (() => { try { return localStorage.getItem(SOUND_KEY) === 'aan'; } catch { return false; } })();

  // Ronde 2 Taak 16: wedstrijdmodus (settings.wedstrijd) → compacte lijst met zoekveld; gewone modus ongewijzigd.
  const wd = () => isWedstrijd(hub.state?.hike);
  /** Tekst alleen schrijven als die verandert (100+ rijen, elke seconde). */
  const zet = (n, txt) => { if (n.textContent !== txt) n.textContent = txt; };
  let zoekterm = '';
  const past = (t) => !wd() || pastBijNummer(t.name, zoekterm);
  const teamsOf = () => {
    const st = hub.state;
    if (!st) return [];
    return sorteerTeams(st.teams.values(), st.hike);
  };
  const elapsed = (t, now = Date.now()) => {
    const c = t.clock; if (!c) return 0;
    return c.elapsedMs + (c.status === 'running' ? now - (clockAt.get(t.id) ?? now) : 0);
  };
  const corrSum = (t) => (t.corrections ?? []).reduce((s, c) => s + c.deltaMs, 0);
  const finalMs = (t, now) => elapsed(t, now) + corrSum(t);

  /** Melding met kruisje en de gekozen duur (Taak 2, F6/F23). */
  function say(text, isError = false) {
    if (text) toonMelding({ tekst: text, soort: isError ? 'fout' : 'succes' });
  }

  async function call(path, body, method = 'POST') {
    try { return await api(path, { method, body }) ?? {}; } catch (e) { say(e.message, true); return null; }
  }
  /** Knop uitschakelen zolang het verzoek loopt (geen dubbele klik). */
  const busy = new Set();
  async function guarded(key, btn, fn) {
    if (busy.has(key)) return;
    busy.add(key); if (btn) btn.disabled = true;
    try { await fn(); } finally { busy.delete(key); if (btn) btn.disabled = false; }
  }

  /**
   * Ronde 6 Taak 8: knoppen "Post bezocht" (override hit op de post) en "Vrijgeven zonder bezoek" (override vrijgegeven).
   * post() → { seq, postLabel } van de verplichte post. De server handelt de melding daarna zelf af.
   */
  function verplichtKnoppen(teamId, post) {
    const zet = (status, btn, klaar) => guarded(`verplicht${teamId}`, btn, async () => {
      const p = post(); if (!p) return;
      if (status === 'vrijgegeven' && !confirm(`Post ${p.postLabel} vrijgeven zonder bezoek? De checkpoints erna tellen dan mee, de post zelf niet.`)) return;
      if (await call(`/api/teams/${teamId}/checkpoints/${p.seq}`, { status }, 'PUT')) say(klaar(p));
    });
    const bezocht = el('button', { type: 'button', class: 'ht-btn ht-btn--klein ht-btn--primair', text: 'Post bezocht' });
    bezocht.onclick = () => zet('hit', bezocht, (p) => `Post ${p.postLabel} telt als bezocht`);
    const vrij = el('button', { type: 'button', class: 'ht-btn ht-btn--klein ht-btn--secundair', text: 'Vrijgeven zonder bezoek' });
    vrij.onclick = () => zet('vrijgegeven', vrij, (p) => `Post ${p.postLabel} vrijgegeven`);
    return [bezocht, vrij];
  }

  // ---- Klok ----
  async function teamClock(t, action) {
    if (action === 'stop' && !confirm(`Klok van ${weergaveNaam(t, hub.state?.hike)} stoppen?`)) return;
    const r = await call(`/api/teams/${t.id}/clock`, { action });
    if (r?.clock) setUndo(false);
    if (r?.clock) { t.clock = r.clock; clockAt.set(t.id, Date.now()); renderAll(); }
  }
  async function hikeClock(action) {
    const st = hub.state; if (!st) return;
    if (action === 'stop' && !await confirmStopAll()) return;
    const r = await call(`/api/hikes/${st.hike.id}/clock`, { action });
    if (!r) { if (action === 'undo_stop') setUndo(false); return; }
    setUndo(action === 'stop' && r.applied?.length > 0);
    say(allClockText(action, r, (id) => { const t = hub.state?.teams.get(id); return t ? weergaveNaam(t, hub.state?.hike) : `team ${id}`; }));
  }
  let canUndo = false;
  function setUndo(v) { canUndo = !!v; undoBtn.hidden = !canUndo; }
  // Bevestiging voor Stop alle: native <dialog>, nooit window.confirm.
  const stopDialog = el('dialog', { class: 'stop-dialoog', 'aria-labelledby': 'stop-dialoog-tekst' },
    el('form', { method: 'dialog' },
      el('p', { id: 'stop-dialoog-tekst', text: 'Alle lopende en gepauzeerde teams finishen? Je kunt dit daarna ongedaan maken.' }),
      el('div', { class: 'btn-row stop-dialoog__knoppen' },
        el('button', { type: 'submit', value: 'annuleer', class: 'ht-btn ht-btn--secundair', text: 'Annuleren' }),
        el('button', { type: 'submit', value: 'stop', class: 'ht-btn ht-btn--primair', text: 'Stop alle' }))));
  function confirmStopAll() {
    return new Promise((resolve) => {
      stopDialog.returnValue = '';
      stopDialog.addEventListener('close', () => resolve(stopDialog.returnValue === 'stop'), { once: true });
      stopDialog.showModal();
    });
  }

  // ---- Teamkaarten ----
  function buildCard(t) {
    const r = {};
    r.name = el('h3', { class: 'ht-teamkaart__naam' });
    r.update = el('div', { class: 'ht-teamkaart__sub' });
    r.time = el('div', { class: 'ht-teamkaart__klok clock-time' });
    r.clock = el('span', { class: 'ht-chip clock-status' });
    r.last = el('span', { class: 'ht-chip ht-chip--rust' });
    r.dist = el('span', { class: 'ht-muted team-distance' });
    r.warn = el('p', { class: 'start-warn', hidden: true });
    r.warn.insertAdjacentHTML('afterbegin', icon('waarschuwing'));
    r.warn.append('Nog niet gestart — controleer of de klok moet starten');
    r.pu = el('p', { class: 'ht-muted team-powerups', hidden: true });
    r.tel = el('p', { class: 'telefoon-letop team-telefoon', hidden: true }); // Ronde 4 Taak 2
    // Ronde 6 Taak 7 (J15): "Pauze bij post …" met de knop "Verder" (Pauze aan staat op het postscherm: daar is de post bekend).
    r.postTekst = el('span');
    r.postVerder = el('button', { type: 'button', class: 'ht-btn ht-btn--klein ht-btn--primair', text: 'Verder',
      onclick: () => guarded(`post${t.id}`, r.postVerder, async () => {
        const res = await call(`/api/teams/${t.id}/post-pauze`, { actie: 'einde' });
        if (res) say(`Klok van ${weergaveNaam(t, hub.state?.hike)} loopt weer`);
      }) });
    r.post = el('div', { class: 'team-postpauze', hidden: true }, r.postTekst, r.postVerder);
    // Fixronde 1 (Q4): "Pauze aan bij post X" als de patrouille nu bij een post is; grijs met uitleg als je niet op de post bent.
    r.postAan = el('button', { type: 'button', class: 'ht-btn ht-btn--klein ht-btn--primair', hidden: true,
      onclick: () => guarded(`post${t.id}`, r.postAan, async () => {
        const cur = hub.state?.teams.get(t.id); const cp = cur?.postHier?.checkpointId; if (cp == null) return;
        const res = await call(`/api/teams/${t.id}/post-pauze`, { actie: 'start', checkpointId: cp });
        if (res) say(`Pauze bij post ${cur.postHier.postLabel} gestart`);
      }) });
    r.postUitleg = el('p', { class: 'ht-muted team-postuitleg', hidden: true });
    r.postAanRij = el('div', { class: 'team-postpauze', hidden: true }, r.postAan);
    // Ronde 6 Taak 8 (Q6 beveiliging 5, B6): verplichte post niet bezocht → "Post bezocht" of "Vrijgeven zonder bezoek".
    r.wachtTekst = el('span');
    r.wachtKnoppen = verplichtKnoppen(t.id, () => hub.state?.teams.get(t.id)?.wachtOpPost);
    r.wacht = el('div', { class: 'team-postpauze team-wacht', hidden: true }, r.wachtTekst, ...r.wachtKnoppen);
    r.counts = el('span');
    r.extra = el('span', { class: 'ht-muted' });
    r.fill = el('div', { class: 'ht-voortgang__vul' });
    r.bar = el('div', { class: 'ht-voortgang__balk', role: 'progressbar', 'aria-label': 'Checkpoints gehaald', 'aria-valuemin': '0' }, r.fill);
    r.btns = {};
    const labels = { start: 'Start', pause: 'Pauze', resume: 'Hervat', stop: 'Stop' };
    const row = el('div', { class: 'ht-teamkaart__acties' });
    for (const [a, l] of Object.entries(labels)) {
      r.btns[a] = iconBtn(`ht-btn ht-btn--klein ${a === 'start' ? 'ht-btn--primair' : 'ht-btn--secundair'}`, l, BTN_ICON[a], { onclick: () => { const cur = hub.state?.teams.get(t.id); if (cur) guarded(`clock${t.id}`, null, () => teamClock(cur, a)).then(() => updateCard(cur)); } });
      row.append(r.btns[a]);
    }
    r.root = el('article', { class: `ht-teamkaart team-card ${teamClass(t.color)}` },
      el('div', { class: 'ht-teamkaart__kop' }, disc(t.color), el('div', {}, r.name, r.update), r.time),
      el('div', { class: 'ht-teamkaart__telling' }, r.clock, r.last, r.dist),
      r.warn,
      r.tel,
      r.post,
      r.postAanRij, r.postUitleg,
      r.wacht,
      r.pu,
      el('div', { class: 'ht-voortgang' }, el('div', { class: 'ht-voortgang__rij' }, r.counts, r.extra), r.bar),
      row);
    return r;
  }

  /** Loopt er een ander team, of is het eerste team al ≥ 5 min geleden gestart? */
  function othersStarted(t, now) {
    let first = Infinity;
    for (const o of hub.state?.teams.values() ?? []) {
      if (o.id === t.id) continue;
      if (o.clock?.status === 'running') return true;
      if (o.clock?.startedAt) first = Math.min(first, o.clock.startedAt);
    }
    return now - first >= 5 * 60000;
  }

  // Uitbreiding Taak 1: ook waarschuwen als het team al buiten de startstraal is of al een checkpoint haalde.
  function leftStart(t) {
    if ((t.statuses ?? []).includes('hit')) return true;
    const st = hub.state?.hike?.settings ?? {};
    const start = hub.state?.hike?.route?.[0];
    const f = t.lastFix;
    if (!start || !f || f.accuracy == null || f.accuracy > (st.maxAccuracyM ?? 50)) return false;
    return distM(f, { lat: start[0] ?? start.lat, lon: start[1] ?? start.lon }) > (st.startRadiusM ?? 30);
  }

  function updateCard(t, now = Date.now()) {
    const r = cards.get(t.id); if (!r) return;
    r.name.textContent = t.name;
    const status = t.clock?.status ?? 'not_started';
    r.clock.textContent = CLOCK_LABELS[status] ?? status;
    r.root.classList.toggle('not-started', status === 'not_started');
    // Spec §6b: een team dat nooit automatisch start krijgt geen meldingen -> zichtbaar markeren.
    const warn = status === 'not_started' && (othersStarted(t, now) || leftStart(t));
    r.root.classList.toggle('ht-teamkaart--aandacht', warn);
    r.warn.hidden = !warn;
    r.clock.dataset.status = status;
    r.clock.className = `ht-chip clock-status ${CLOCK_CHIP[status] ?? 'ht-chip--rust'}`;
    r.time.textContent = status === 'not_started' ? '–:–' : formatDuration(elapsed(t, now));
    r.time.classList.toggle('ht-muted', status === 'not_started');
    r.update.textContent = t.lastFix
      ? `${formatAgo(Math.max(0, now - t.lastFix.ts))}${t.lastFix.accuracy != null ? ` · ±${Math.round(t.lastFix.accuracy)} m` : ''}`
      : 'Nog geen locatie ontvangen';
    r.dist.textContent = `${formatDistance(t.distanceM ?? 0)} gelopen`;
    // Ronde 4 Taak 2 (H2): vlag van de patrouilletelefoon; vervalt 5 min na de laatste vlag (elke seconde bijgewerkt).
    const reden = letOpReden(t.telefoon, now);
    const telTekst = reden ? `Telefoon: let op (${reden})` : '';
    if (r.tel.textContent !== telTekst) r.tel.textContent = telTekst;
    r.tel.hidden = !reden;
    const s = t.statuses ?? [];
    const hit = s.filter((x) => x === 'hit').length;
    const skipped = s.filter((x) => x === 'skipped_open' || x === 'skipped_approved').length;
    const rejected = s.filter((x) => x === 'rejected').length;
    r.counts.textContent = `${hit} van ${s.length} gehaald`;
    // Ronde 5 Taak 8 (I16): checkpoints die niet live zijn afgestreept, met hun label ("CP 3 na controle").
    const bronnen = (t.bronnen ?? []).map((b, i) => (bronLabel(b) ? `CP ${i + 1} ${bronLabel(b)}` : null)).filter(Boolean);
    r.extra.textContent = `${skipped} overgeslagen · ${rejected} afgekeurd${bronnen.length ? ` · ${bronnen.join(', ')}` : ''}`;
    r.fill.style.width = `${s.length ? Math.round((hit / s.length) * 100) : 0}%`;
    // Zonder checkpoints geen voortgangsbalk (aria-valuemax=0 is ongeldig).
    r.bar.hidden = !s.length;
    r.bar.setAttribute('aria-valuemax', String(s.length));
    r.bar.setAttribute('aria-valuenow', String(hit));
    let lastSeq = -1;
    s.forEach((x, i) => { if (x === 'hit') lastSeq = i; });
    r.last.textContent = lastSeq >= 0
      ? `Laatst CP ${lastSeq + 1}${t.lastHitAt ? ` · ${formatAgo(now - t.lastHitAt)}` : ''}`
      : 'Nog geen CP gehaald';
    const pl = postPauzeLabel(t.postPauze);
    if (r.postTekst.textContent !== pl) r.postTekst.textContent = pl;
    r.post.hidden = !pl;
    const postCp = t.postPauze && (hub.state?.checkpoints ?? []).find((c) => c.id === t.postPauze.checkpointId);
    r.postVerder.hidden = postCp?.postInstellingen?.einde?.leiding === false;
    const pk = pauzeAanKnop(t, hub.state?.checkpoints);
    r.postAanRij.hidden = !pk; r.postAan.hidden = !pk;
    if (pk && r.postAan.textContent !== pk.tekst) r.postAan.textContent = pk.tekst;
    if (pk && !busy.has(`post${t.id}`)) r.postAan.disabled = pk.grijs;
    // Verder ook grijs als je niet bij de post van de lopende pauze bent (Q4); de server weigert dan met 403.
    const hb = t.postPauze && t.postHier?.checkpointId === t.postPauze.checkpointId ? t.postHier.bedienen : null;
    if (!busy.has(`post${t.id}`)) r.postVerder.disabled = !!hb && !hb.ok;
    const ut = pk?.grijs ? pk.uitleg : hb && !hb.ok ? bedienTekst(hb) : '';
    if (r.postUitleg.textContent !== ut) r.postUitleg.textContent = ut;
    r.postUitleg.hidden = !ut;
    const wl = wachtOpPostLabel(t.wachtOpPost);
    if (r.wachtTekst.textContent !== wl) r.wachtTekst.textContent = wl;
    r.wacht.hidden = !wl;
    const pu = powerupRegel(t.powerups);
    if (r.pu.textContent !== pu) { r.pu.textContent = pu; r.pu.hidden = !pu; }
    const v = validActions(status);
    for (const [a, b] of Object.entries(r.btns)) b.disabled = !v[a] || busy.has(`clock${t.id}`);
  }

  // ---- Klassement ----
  function formFor(t) {
    let f = forms.get(t.id);
    if (f) return f;
    const sign = el('select', { class: 'ht-invoer corr-teken', 'aria-label': 'Teken' }, el('option', { value: '+', text: '+' }), el('option', { value: '-', text: '−' }));
    const time = el('input', { type: 'text', class: 'ht-invoer ht-num corr-tijd', inputmode: 'numeric', placeholder: 'mm:ss', size: '5', 'aria-label': 'Tijd (mm:ss)' });
    const reason = el('input', { type: 'text', class: 'ht-invoer corr-reden', placeholder: 'reden', 'aria-label': 'Reden' });
    // Veldfout (K3-uitzondering): blijft staan tot de velden kloppen.
    const fout = el('p', { class: 'ht-veld__fout corr-fout', role: 'alert', hidden: '' });
    const check = () => {
      const p = parseMmSs(time.value);
      if (p?.secs == null || p.secs === 0) return 'Correctie moet een tijd hebben (mm:ss)';
      if (!reason.value.trim()) return 'Reden is verplicht';
      return '';
    };
    const toonFout = (t) => { fout.textContent = t; fout.hidden = !t; };
    for (const inp of [time, reason]) inp.addEventListener('input', () => { if (!fout.hidden) toonFout(check()); });
    f = el('form', { class: 'corr-form' }, el('span', { class: 'corr-label', text: 'Correctie' }), sign, time, reason, el('button', { type: 'submit', class: 'ht-btn ht-btn--secundair ht-btn--klein', text: 'Toevoegen' }), fout);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = parseMmSs(time.value);
      const secs = p?.secs;
      if (p && p.sign != null) sign.value = p.sign > 0 ? '+' : '-';
      const probleem = check();
      toonFout(probleem);
      if (probleem) return;
      await guarded(`corr${t.id}`, f.querySelector('button'), async () => {
        const r = await call(`/api/teams/${t.id}/corrections`, { deltaSeconds: sign.value === '-' ? -secs : secs, reason: reason.value.trim() });
        if (r) { time.value = ''; reason.value = ''; sign.value = '+'; say('Correctie opgeslagen.'); }
      });
    });
    forms.set(t.id, f);
    return f;
  }

  // Taak 5 (F15): vaste volgorde (volgorde.js); de plaats staat als "1e", "2e" … bij het team.
  // Rijen worden per team-id ter plekke bijgewerkt (nooit herbouwd), zodat een open correctieformulier,
  // de focus, ingevulde waarden en de scrollpositie blijven staan, ook bij live updates van andere teams.
  const rankRows = new Map(); // teamId -> {root, pos, disc, name, chip, start, corr, ref}
  const leegRank = el('p', { class: 'ht-muted', text: 'Geen teams' });
  function rankRow(t) {
    const r = {
      pos: el('span', { class: 'ht-plaats rank-pos' }), disc: disc(t.color, true), name: el('span', { class: 'rank-name' }),
      chip: el('span', { class: 'ht-chip' }), start: el('span'), postPauze: el('div', { class: 'rank-times ht-muted', hidden: true }), bron: el('div', { class: 'rank-times ht-muted rank-bron' }), corr: el('ul', { class: 'corr-list' }),
      ref: { t, measured: el('span', { class: 'ht-num' }), final: el('strong', { class: 'ht-num' }), paused: el('span', { class: 'ht-num' }) },
    };
    r.root = el('div', { class: 'rank-row' },
      el('div', { class: 'rank-head' }, r.pos, r.disc, r.name, r.chip),
      el('div', { class: 'rank-times ht-muted' }, r.start, r.ref.paused), r.postPauze, r.bron,
      el('div', { class: 'rank-times' }, el('span', { text: 'Gemeten: ' }), r.ref.measured, el('span', { text: ' · Eindtijd: ' }), r.ref.final),
      r.corr, formFor(t));
    return r;
  }
  // Fix ronde 1: handmatige scroll-anker. Het veld waarin je bezig bent (focus, anders het laatst gebruikte
  // correctieformulier) houdt dezelfde plek op het scherm als lijsten erboven groeien of krimpen (ook iOS Safari).
  // Eén anker rond de hele update (kaarten, meldingen én klassement): alles boven het anker in .panel telt mee.
  let lastForm = null;
  const wisIndex = new Map(); // teamId -> index van de aangetikte Verwijder-knop (vóór guarded hem uitschakelt)
  let ankerDiepte = 0, focusNa = null;
  function scrollAnker() {
    const box = rankingBox.closest('.panel');
    if (!box) return () => {};
    const act = document.activeElement;
    let anker = act && act !== document.body && rankingBox.contains(act) ? act : null;
    if (!anker && lastForm?.isConnected) {
      // Laatst gebruikte formulier alleen als het (deels) zichtbaar is; anders niet ankeren.
      const f = lastForm.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (f.bottom > b.top && f.top < b.bottom) anker = lastForm;
    }
    if (!anker) return () => {};
    const voor = anker.getBoundingClientRect().top;
    return (nieuw = anker) => {
      if (!nieuw.isConnected) return;
      const d = Math.round(nieuw.getBoundingClientRect().top - voor);
      if (d) box.scrollTop += d; // alleen schrijven bij verschil (iOS-momentumscroll niet stoppen)
    };
  }
  /** Voert fn uit binnen één scroll-anker; geneste aanroepen delen het buitenste anker. */
  function metAnker(fn) {
    if (ankerDiepte) return fn();
    ankerDiepte++;
    const herstel = scrollAnker();
    try { return fn(); } finally {
      ankerDiepte--;
      const n = focusNa; focusNa = null;
      if (n) { n.focus({ preventScroll: true }); herstel(n); } else herstel();
    }
  }
  function renderRanking() { metAnker(renderRankingNu); }
  function renderRankingNu() {
    const now = Date.now();
    // focusNa: na "Verwijder" focus naar de volgende Verwijder-knop of het tijdveld van het formulier // na "Verwijder": focus naar de volgende Verwijder-knop of het tijdveld van het formulier
    const list = teamsOf();
    const plaats = plaatsen(list.map((t) => ({ id: t.id, status: t.clock?.status ?? 'not_started', t })), (x) => finalMs(x.t, now));
    for (const id of [...rankRows.keys()]) if (!list.some((t) => t.id === id)) { rankRows.get(id).root.remove(); rankRows.delete(id); forms.delete(id); }
    rankingRefs = [];
    for (const t of list) {
      let r = rankRows.get(t.id);
      if (!r) { r = rankRow(t); rankRows.set(t.id, r); }
      r.ref.t = t;
      rankingRefs.push(r.ref);
      const status = t.clock?.status ?? 'not_started';
      const p = plaats.get(t.id);
      r.root.className = `rank-row ${teamClass(t.color)}`;
      r.pos.className = `ht-plaats rank-pos${p === 1 ? ' ht-plaats--1' : ''}`;
      r.pos.replaceChildren(p ? `${p}e` : el('span', { 'aria-hidden': 'true', text: '–' }), el('span', { class: 'ht-visueel-verborgen', text: p ? ' plaats' : 'geen plaats' }));
      r.disc.className = `ht-schijf ht-schijf--s ${teamClass(t.color)}`; r.disc.textContent = TEAM_LETTER[t.color] ?? 'L';
      r.disc.hidden = wd(); // Taak 16: geen kleurschijf in de wedstrijdmodus
      zet(r.name, weergaveNaam(t, hub.state?.hike));
      r.root.hidden = !past(t);
      r.chip.className = `ht-chip ${CLOCK_CHIP[status] ?? 'ht-chip--rust'}`; r.chip.textContent = CLOCK_LABELS[status] ?? status;
      r.start.textContent = `Start: ${t.clock?.startedAt ? formatTime(t.clock.startedAt) : '—'} · Pauzeduur: `;
      zet(r.postPauze, pauzeBijPostenTekst(t.postPauzeMs)); r.postPauze.hidden = !r.postPauze.textContent; // Fixronde 1 (J12)
      // Ronde 5 Taak 3: hoe de klok startte en stopte (QR-scan, GPS of leiding).
      const bron = [klokBronTekst('Gestart', t.clock?.startedAt, t.clock?.startedBy), klokBronTekst('Gestopt', t.clock?.finishedAt, t.clock?.stoppedBy)].filter(Boolean).join(' · ');
      zet(r.bron, bron); r.bron.hidden = !bron;
      // Correctielijst alleen vervangen als die echt veranderd is (geen focusverlies op een Verwijder-knop bij andere updates).
      const sleutel = (t.corrections ?? []).map((c) => `${c.id}:${c.deltaMs}:${c.reason}`).join('|');
      if (r.corr.dataset.sleutel !== sleutel) {
        r.corr.dataset.sleutel = sleutel;
        const knoppen = [...r.corr.querySelectorAll('button')];
        const fi = wisIndex.has(t.id) ? wisIndex.get(t.id) : knoppen.indexOf(document.activeElement);
        wisIndex.delete(t.id);
        r.corr.replaceChildren(...(t.corrections ?? []).map((c, ci) => el('li', {}, el('span', { class: 'ht-num corr-delta', text: signed(c.deltaMs) }), el('span', { class: 'corr-reden-tekst', text: c.reason }),
          el('button', { type: 'button', class: 'ht-btn ht-btn--stil ht-btn--klein link-btn', text: 'Verwijder', 'aria-label': 'Correctie verwijderen', onclick: (e) => {
            if (!confirm(`Correctie ${signed(c.deltaMs)} (${c.reason}) verwijderen?`)) return;
            wisIndex.set(t.id, ci);
            guarded(`del${c.id}`, e.currentTarget, () => call(`/api/corrections/${c.id}`, undefined, 'DELETE')); // 'totals'-event werkt alle tabs bij
          } }))));
        r.corr.hidden = !r.corr.children.length;
        if (fi >= 0) {
          const nieuw = [...r.corr.querySelectorAll('button')];
          focusNa = nieuw[Math.min(fi, nieuw.length - 1)] ?? forms.get(t.id)?.querySelector('input');
        }
      }
    }
    // Alleen DOM-volgorde aanpassen waar die afwijkt (normaal nooit: de volgorde ligt vast).
    let prev = null;
    for (const t of list) {
      const node = rankRows.get(t.id).root;
      const want = prev ? prev.nextSibling : rankingBox.firstChild;
      if (want !== node) rankingBox.insertBefore(node, want);
      prev = node;
    }
    if (!list.length) rankingBox.append(leegRank); else leegRank.remove();
    tickRanking(now);
  }
  function tickRanking(now) {
    for (const r of rankingRefs) {
      const st = r.t.clock?.status ?? 'not_started';
      zet(r.measured, st === 'not_started' ? '—' : formatDuration(elapsed(r.t, now)));
      zet(r.final, st === 'not_started' ? '—' : formatDuration(finalMs(r.t, now)));
      const c = r.t.clock;
      zet(r.paused, !c || st === 'not_started' ? '—' : formatDuration(c.pausedMs + (st === 'paused' ? now - (clockAt.get(r.t.id) ?? now) : 0)));
    }
  }

  // ---- Meldingen ----
  function beep() {
    if (!soundOn) return;
    if (!audio) { renderSound(); return; }
    try {
      audio.resume?.();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.3, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.6);
      o.start(); o.stop(audio.currentTime + 0.6);
    } catch { /* geen geluid */ }
  }
  // Ronde 6 Taak 7: melding "al 30 minuten op pauze bij post …" (tekst van de server; na herladen opnieuw opgebouwd).
  const alertText = (a) => (a.kind === 'post_verplicht' ? a.tekst ?? `${a.teamName}: nog niet bij post ${a.postLabel ?? '?'} gezien` : a.kind === 'post_pauze' ? postPauzeAlertTekst(a, hub.state?.teams.get(a.teamId)?.postPauze) : `${weergaveNaam({ name: a.teamName }, hub.state?.hike)}: ${
    a.kind === 'scan_afstand' ? `scan op afstand (± ${a.afstandM} m)` : a.kind === 'scan_te_vroeg' ? 'finish-scan te vroeg'
      : `${a.minutes} min ${a.kind === 'off_route' ? 'buiten de route' : 'geen checkpoint'}`}`);
  // Toast per melding: kruisje sluit alleen de toast; de melding blijft in het tabblad Meldingen (K3).
  // "Gezien" handelt de melding af (zoals voorheen).
  const toasts = new Map();
  const piepRem = maakPiepRem(30000);
  function toast(a) {
    toasts.set(a.id, toonMelding({
      tekst: alertText(a), soort: 'team', team: { color: a.color, letter: wd() ? String(a.teamName ?? '') : TEAM_LETTER[a.color] ?? 'L' },
      detail: a.createdAt ? `Melding om ${formatTime(a.createdAt)}` : undefined,
      actie: { label: 'Gezien', onClick: (e) => dismiss(a.id, e.currentTarget) },
    }));
  }
  function dismiss(id, btn) {
    const pad = String(id).startsWith('scan-') ? `/api/scans/${String(id).slice(5)}/gezien` : `/api/alerts/${id}/dismiss`;
    return guarded(`alert${id}`, btn, async () => { if (await call(pad, {})) removeAlert(id); });
  }
  function removeAlert(id) {
    alerts = alerts.filter((a) => a.id !== id);
    scanMeldingen = scanMeldingen.filter((a) => a.id !== id);
    toasts.get(id)?.sluit(); toasts.delete(id);
    renderAlerts();
  }
  // F23: per leiding (per apparaat) kiezen hoe lang meldingen blijven staan; geldt direct voor nieuwe meldingen.
  const duurSelect = el('select', { class: 'ht-invoer melding-keuze__veld', id: 'melding-duur' },
    ...DUUR_KEUZES.map((k) => el('option', { value: k.ms == null ? 'uit' : String(k.ms), text: k.label })));
  duurSelect.value = meldingDuur() == null ? 'uit' : String(meldingDuur());
  duurSelect.addEventListener('change', () => zetMeldingDuur(duurSelect.value === 'uit' ? null : Number(duurSelect.value)));
  const duurKeuze = el('label', { class: 'ht-veld melding-keuze', for: 'melding-duur' },
    el('span', { class: 'ht-veld__label', text: 'Meldingen verdwijnen na:' }), duurSelect);
  // Ronde 3 Taak 8 (L8): sorteren "Meest recent" of "Per patrouille", per apparaat onthouden, in beide modi.
  const volgordeSelect = el('select', { class: 'ht-invoer melding-keuze__veld', id: 'melding-volgorde' },
    ...VOLGORDES.map((k) => el('option', { value: k.waarde, text: k.label })));
  volgordeSelect.value = meldingVolgorde();
  volgordeSelect.addEventListener('change', () => { zetMeldingVolgorde(volgordeSelect.value); renderAlerts(); });
  const volgordeKeuze = el('label', { class: 'ht-veld melding-keuze', for: 'melding-volgorde' },
    el('span', { class: 'ht-veld__label', text: 'Sorteren:' }), volgordeSelect);
  const groepKop = (g) => `${weergaveNaam(g.team, hub.state?.hike)} · ${g.meldingen.length} ${g.meldingen.length === 1 ? 'melding' : 'meldingen'}`;

  // Een stroom meldingen (wedstrijdmodus, 100+ tegelijk) bouwt de lijst één keer op i.p.v. per melding.
  let alertTimer = null;
  function scheduleAlerts() { alertTimer ??= setTimeout(() => { alertTimer = null; renderAlerts(); }, 150); }
  function renderAlerts() { metAnker(() => { const herstel = alertAnker(); renderAlertsNu(); herstel(); }); }
  /**
   * Ronde 3 Taak 8: scrollpositie in de meldingenlijst vasthouden. Anker = eerste zichtbare melding (of, als die net is
   * afgehandeld, de eerstvolgende die er nog is); na het opnieuw opbouwen staat die weer op dezelfde hoogte.
   */
  function alertAnker() {
    const box = els.alerts.closest('.panel');
    if (!box || !box.scrollTop) return () => {};
    const top = box.getBoundingClientRect().top;
    const lis = [...els.alerts.querySelectorAll('li[data-alert-id]')];
    const i = lis.findIndex((li) => li.getBoundingClientRect().bottom > top);
    if (i < 0) return () => {};
    const kandidaten = lis.slice(i, i + 10).map((li) => ({ id: li.dataset.alertId, y: li.getBoundingClientRect().top }));
    return () => {
      for (const k of kandidaten) {
        const n = els.alerts.querySelector(`li[data-alert-id="${k.id}"]`);
        if (!n) continue;
        const d = Math.round(n.getBoundingClientRect().top - k.y);
        if (d) box.scrollTop += d;
        return;
      }
    };
  }
  function renderAlertsNu() {
    els.alerts.replaceChildren(el('h2', { class: 'panel-kop', text: 'Meldingen' }), el('div', { class: 'melding-keuzes' }, volgordeKeuze, duurKeuze));
    const lijst = alleMeldingen();
    if (!lijst.length) { els.alerts.append(el('p', { class: 'ht-muted', text: 'Geen open meldingen' })); }
    const groepen = groepeerMeldingen(lijst, { volgorde: volgordeSelect.value, hike: hub.state?.hike, teams: hub.state?.teams });
    for (const g of groepen) {
      const ul = el('ul', { class: 'alert-list' });
      for (const a of g.meldingen) {
        const li = el('li', { class: teamClass(a.color), 'data-alert-id': String(a.id) }, disc(a.color, false, wd() ? String(a.teamName ?? '') : null),
          el('div', { class: 'alert-text' }, el('span', { text: alertText(a) }), el('small', { class: 'ht-muted', text: `Om ${formatTime(a.createdAt)}` })),
          iconBtn('ht-btn ht-btn--secundair ht-btn--klein', 'Gezien', 'vink', { onclick: (e) => dismiss(a.id, e.currentTarget) }));
        // Ronde 6 Taak 8: verplichte post — direct beslissen vanuit de melding.
        if (a.kind === 'post_verplicht' && a.seq != null) li.append(el('div', { class: 'alert-acties' }, ...verplichtKnoppen(a.teamId, () => a)));
        ul.append(li);
      }
      if (g.team) els.alerts.append(el('section', { class: 'alert-groep' }, el('h3', { class: 'alert-groep__kop', text: groepKop(g) }), ul));
      else els.alerts.append(ul);
    }
    els.onAlertCount?.(lijst.length);
  }

  // Geluid aan/uit; voorkeur in localStorage. Browsers staan geluid pas toe na een aanraking van de pagina,
  // dus na herladen in stand "aan" staat in het menu een uitleg tot de eerste aanraking (ronde 3 Taak 6: de menuknop blijft neutraal).
  const audioReady = () => !!audio && audio.state !== 'suspended';
  function renderSound() {
    const locked = soundOn && !audioReady();
    els.soundBtn.classList.toggle('is-aan', soundOn && !locked);
    els.soundBtn.setAttribute('aria-pressed', String(soundOn));
    els.soundBtn.title = '';
    const staat = locked
      ? '<span class="leiding-geluid__uitleg">Tik ergens op de pagina om geluid aan te zetten</span>'
      : `<span class="leiding-geluid__staat" aria-hidden="true">${soundOn ? 'aan' : 'uit'}</span>`;
    els.soundBtn.innerHTML = `${icon(soundOn ? 'geluid' : 'geluiduit')}<span class="leiding-geluid__tekst">Geluid${staat}</span>`;
  }
  function unlockAudio() {
    audio ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    audio.onstatechange ??= () => renderSound();
    audio.resume?.()?.then?.(renderSound, () => {});
  }
  // Eerste aanraking of toets ergens op de pagina (ook slepen of knijpen op de kaart) geeft het geluid vrij.
  // Een aanraking op een touchscreen telt pas bij het loslaten als gebruikersactie, daarom ook pointerup/touchend.
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) {
    document.addEventListener(type, (e) => {
      if (!soundOn || audioReady() || els.soundBtn.contains(e.target)) return;
      try { unlockAudio(); } catch { /* geen geluid */ }
      renderSound();
    }, { capture: true, passive: true });
  }
  els.soundBtn.addEventListener('click', () => {
    const wasLocked = soundOn && !audioReady();
    soundOn = wasLocked || !soundOn;
    try { localStorage.setItem(SOUND_KEY, soundOn ? 'aan' : 'uit'); } catch { /* privemodus */ }
    if (soundOn) {
      try { unlockAudio(); } catch {
        soundOn = false; // knop niet laten hangen op 'aan' zonder AudioContext
        try { localStorage.setItem(SOUND_KEY, 'uit'); } catch { /* privemodus */ }
        say('Geluid wordt niet ondersteund', true);
      }
    }
    renderSound();
    beep();
  });
  renderSound();

  // ---- Opbouw ----
  const allRow = el('div', { class: 'btn-row all-row' },
    iconBtn('ht-btn ht-btn--primair ht-btn--klein', 'Start alle', 'play', { onclick: () => hikeClock('start') }),
    iconBtn('ht-btn ht-btn--secundair ht-btn--klein', 'Pauzeer alle', 'pauze', { onclick: () => hikeClock('pause') }),
    iconBtn('ht-btn ht-btn--secundair ht-btn--klein', 'Hervat alle', 'play', { onclick: () => hikeClock('resume') }),
    iconBtn('ht-btn ht-btn--secundair ht-btn--klein', 'Stop alle', 'vlag', { onclick: (e) => guarded('stopAll', e.currentTarget, () => hikeClock('stop')) }));
  const undoBtn = iconBtn('ht-btn ht-btn--secundair ht-btn--klein undo-stop', 'Stop alle ongedaan maken', 'play',
    { hidden: '', onclick: (e) => guarded('undoStop', e.currentTarget, () => hikeClock('undo_stop')) });
  const cardBox = el('div', { class: 'cards' });
  const rankingBox = el('div', { class: 'ranking' });
  rankingBox.addEventListener('focusin', (e) => { const f = e.target.closest?.('form'); if (f) lastForm = f; });
  // Taak 16: zoekveld + compacte lijst (alleen in de wedstrijdmodus zichtbaar).
  const zoekInput = el('input', { type: 'search', id: 'teams-zoek', class: 'ht-invoer', inputmode: 'numeric', placeholder: 'Zoek nummer', autocomplete: 'off' });
  const zoekBox = el('div', { class: 'wd-zoek', hidden: '' }, el('label', { for: 'teams-zoek', class: 'ht-veld__label', text: 'Zoek nummer' }), zoekInput);
  const lijstBox = el('ul', { class: 'wd-lijst', hidden: '' });
  const lijstLeeg = el('li', { class: 'ht-muted wd-geen', text: 'Geen patrouille met dit nummer' });
  zoekInput.addEventListener('input', () => { zoekterm = zoekInput.value; filterLijst(); });
  els.teams.replaceChildren(el('h2', { class: 'panel-kop', text: 'Teams' }), allRow, undoBtn, stopDialog, zoekBox, lijstBox, cardBox, el('h2', { class: 'panel-kop', text: 'Klassement' }), rankingBox);

  // ---- Taak 16: compacte lijst (wedstrijdmodus) ----
  // Eén rij per team, in vaste volgorde (op nummer). Rijen worden één keer gebouwd en daarna alleen de tekst die
  // verandert bijgewerkt; zoeken zet alleen hidden. Tik op het nummer → kaart; tik op de rij → volledige teamkaart.
  const rijen = new Map(); // teamId -> refs
  function bouwRij(t) {
    const r = {};
    r.nr = el('button', { type: 'button', class: 'ht-btn ht-btn--secundair wd-nr' });
    r.nr.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); els.onJump?.(t.id); });
    r.chip = el('span', { class: 'ht-chip' });
    r.cp = el('span', { class: 'ht-num' });
    r.ago = el('span', { class: 'ht-muted' });
    r.tijd = el('span', { class: 'wd-tijd ht-num' });
    r.sum = el('summary', {}, r.nr, el('div', { class: 'wd-info' }, el('div', { class: 'wd-info__rij' }, r.chip, r.cp), el('div', { class: 'wd-info__rij' }, r.ago)), r.tijd);
    r.root = el('details', { class: 'wd-rij' }, r.sum);
    r.li = el('li', {}, r.root);
    r.root.addEventListener('toggle', () => {
      if (!r.root.open) return;
      const cur = hub.state?.teams.get(t.id); if (!cur) return;
      if (!cards.has(t.id)) cards.set(t.id, buildCard(cur));
      if (!cards.get(t.id).root.isConnected) r.root.append(cards.get(t.id).root);
      updateCard(cur);
    });
    return r;
  }
  function updateRij(t, now) {
    const r = rijen.get(t.id); if (!r) return;
    zet(r.nr, String(t.name));
    const label = `${weergaveNaam(t, hub.state?.hike)} op de kaart`;
    if (r.nr.getAttribute('aria-label') !== label) r.nr.setAttribute('aria-label', label);
    const status = t.clock?.status ?? 'not_started';
    const cls = `ht-chip ${CLOCK_CHIP[status] ?? 'ht-chip--rust'}`;
    if (r.chip.className !== cls) r.chip.className = cls;
    zet(r.chip, CLOCK_LABELS[status] ?? status);
    const s = t.statuses ?? [];
    zet(r.cp, `${s.filter((x) => x === 'hit').length} van ${s.length} CP`);
    zet(r.ago, t.lastFix ? `Locatie ${formatAgo(Math.max(0, now - t.lastFix.ts))}` : 'Nog geen locatie');
    zet(r.tijd, status === 'not_started' ? '–:–' : formatDuration(elapsed(t, now)));
  }
  function filterLijst() {
    let zichtbaar = 0;
    for (const [id, r] of rijen) {
      const t = hub.state?.teams.get(id);
      const ok = !!t && past(t);
      if (r.li.hidden === ok) r.li.hidden = !ok;
      if (ok) zichtbaar++;
    }
    if (!zichtbaar && rijen.size) lijstBox.append(lijstLeeg); else lijstLeeg.remove();
    for (const [id, r] of rankRows) { const t = hub.state?.teams.get(id); if (t) r.root.hidden = !past(t); }
  }
  function renderLijst(list, now) {
    for (const id of [...rijen.keys()]) if (!list.some((t) => t.id === id)) { rijen.get(id).li.remove(); rijen.delete(id); }
    let prev = null;
    for (const t of list) {
      let r = rijen.get(t.id);
      if (!r) { r = bouwRij(t); rijen.set(t.id, r); }
      const want = prev ? prev.nextSibling : lijstBox.firstChild;
      if (want !== r.li) lijstBox.insertBefore(r.li, want);
      prev = r.li;
      updateRij(t, now);
    }
    filterLijst();
  }

  function renderAll() { metAnker(renderAllNu); }
  function renderAllNu() {
    const now = Date.now();
    const list = teamsOf();
    for (const id of [...cards.keys()]) if (!hub.state?.teams.has(id)) cards.delete(id);
    const w = wd();
    zoekBox.hidden = !w; lijstBox.hidden = !w; cardBox.hidden = w;
    if (w) {
      cardBox.replaceChildren();
      renderLijst(list, now);
      for (const t of list) updateCard(t, now); // alleen geopende rijen hebben een kaart
      renderRanking();
      return;
    }
    for (const r of rijen.values()) r.li.remove();
    rijen.clear();
    for (const t of list) if (!cards.has(t.id)) cards.set(t.id, buildCard(t));
    cardBox.replaceChildren(...list.map((t) => cards.get(t.id).root));
    if (!list.length) cardBox.append(el('p', { class: 'ht-muted', text: 'Geen teams in deze hike' }));
    for (const t of list) updateCard(t, now);
    renderRanking();
  }

  let rankTimer = null;
  function scheduleRanking(ms = 300) { if (!rankTimer) rankTimer = setTimeout(() => { rankTimer = null; renderRanking(); }, ms); }

  function onLive(st) {
    const now = Date.now();
    clockAt.clear();
    if (st) for (const t of st.teams.values()) clockAt.set(t.id, now);
    const names = new Map(st ? [...st.teams.values()].map((t) => [t.id, t]) : []);
    const per = st?.hike?.settings?.alertMinutes ?? 5;
    alerts = (st?.openAlerts ?? []).map((a) => ({
      tekst: a.tekst, id: a.id, teamId: a.teamId, teamName: a.teamName ?? names.get(a.teamId)?.name ?? '?',
      color: a.color ?? names.get(a.teamId)?.color, kind: a.kind ?? 'no_checkpoint', createdAt: a.createdAt,
      seq: a.seq, checkpointId: a.checkpointId, postLabel: a.postLabel, voorstel: a.voorstel, // Ronde 6 Taak 8
      minutes: a.minutes ?? (a.kind === 'off_route' && a.refAt != null
        ? Math.floor((a.createdAt - a.refAt) / 60000) : (a.n ?? 1) * per),
    }));
    setUndo(st?.canUndoStop);
    renderAll(); renderAlerts();
    laadScans();
  }
  // Ronde 5 Taak 3 (I3): scanmeldingen ("scan op afstand", "finish-scan te vroeg") in dezelfde lijst, met "Gezien".
  let scanSeq = 0;
  async function laadScans({ nieuw = false } = {}) {
    const hike = hub.state?.hike;
    const my = ++scanSeq;
    if (!hike) { scanMeldingen = []; return; }
    let lijst;
    try { lijst = await api(`/api/hikes/${hike.id}/scans`); } catch { return; }
    if (my !== scanSeq) return;
    const oud = new Set(scanMeldingen.map((a) => a.id));
    scanMeldingen = (lijst ?? []).filter((s) => s.melding && s.gezienOp == null && s.teamId != null).map((s) => {
      const t = hub.state?.teams.get(s.teamId);
      return { id: `scan-${s.id}`, teamId: s.teamId, teamName: t?.name ?? s.teamName ?? '?', color: t?.color,
        kind: s.melding === 'afstand' ? 'scan_afstand' : 'scan_te_vroeg', afstandM: s.afstandM, createdAt: s.at };
    });
    renderAlerts();
    if (nieuw && !wd()) for (const a of scanMeldingen) if (!oud.has(a.id)) { toast(a); beep(); }
  }
  hub.on('scan', (m) => { if (m?.melding) laadScans({ nieuw: true }); });
  hub.on('live', onLive);
  hub.on('location', (loc) => { if (loc.kind === 'team') dirty.add(loc.id); });
  hub.on('progress', (p) => { dirty.add(p.teamId); });
  hub.on('distance', (d) => { dirty.add(d.teamId); });
  hub.on('clock', (c) => { clockAt.set(c.teamId, Date.now()); dirty.add(c.teamId); scheduleRanking(); });
  hub.on('totals', (m) => {
    const t = hub.state?.teams.get(m.teamId); if (!t) return;
    t.corrections = m.corrections; t.totalMs = m.totalMs; scheduleRanking();
  });
  hub.on('alert', (a) => {
    if (alerts.some((x) => x.id === a.id)) return;
    alerts.push(a); scheduleAlerts();
    // Ronde 3 Taak 8 (L7): in de wedstrijdmodus geen pop-up, alleen de lijst + teller; hoogstens één piep per 30 s.
    if (!hub.state) return; // eerste laadronde: modus nog onbekend; onLive zet de lijst toch opnieuw
    if (!wd()) { toast(a); beep(); } else if (soundOn && audioReady() && piepRem()) beep();
  });
  hub.on('alertDismissed', (m) => removeAlert(m.id));
  hub.on('powerup', (m) => { dirty.add(m.teamId); });
  hub.on('postPauze', (m) => { dirty.add(m.teamId); });
  hub.on('postStand', (ids) => { for (const id of ids) dirty.add(id); scheduleRanking(); }); // Eindreview I2: lichte herlaad

  // Zware updates gedrosseld: hooguit elke 500 ms alleen de gewijzigde kaarten.
  setInterval(() => {
    if (!dirty.size) return;
    const now = Date.now();
    metAnker(() => { for (const id of dirty) { const t = hub.state?.teams.get(id); if (t) { updateCard(t, now); updateRij(t, now); } } });
    dirty.clear();
  }, 500);
  // Elke seconde: 'x s geleden' en lopende klokken bijwerken (alleen tekst).
  setInterval(() => {
    const now = Date.now();
    metAnker(() => { for (const t of teamsOf()) { updateCard(t, now); updateRij(t, now); } tickRanking(now); });
  }, 1000);

  onLive(hub.state);
  return { renderAll };
}
