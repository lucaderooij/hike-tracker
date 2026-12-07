// Ronde 6 Taak 7 (J12, J15, J16, Q4, Q10): postscherm voor leiding — per post de patrouilles met hun stand
// (Nu hier / Geweest / Nog niet geweest), de knoppen "Pauze aan" en "Verder" en het postlogboek (nieuwste bovenaan).
// Pure helpers bovenaan (getest in test/postscherm.page.test.js); de DOM-opbouw in createPostscherm.
// De server controleert zelf of leiding bij de post is (403 "Je bent niet bij deze post"); kijken mag altijd.
import { postBezoekRegel } from '../hike/logTekst.js';
import { TEAM_LETTER } from '../shared/colors.js';

export const STAND_TEKST = { nu_hier: 'Nu hier', geweest: 'Geweest', nog_niet: 'Nog niet geweest' };
const p2 = (n) => String(n).padStart(2, '0');
/** Epoch-ms → "14:02". */
export const uurMin = (ts) => { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/** Precies één stand per patrouille: "Nu hier", "Geweest (14:02)" of "Nog niet geweest". */
export function standTekst(p, tijd = uurMin) {
  if (p.stand === 'geweest') return p.tijd != null ? `Geweest (${tijd(p.tijd)})` : 'Geweest';
  return STAND_TEKST[p.stand] ?? STAND_TEKST.nog_niet;
}

/** "Bij de post" (Nu hier) bovenaan, daarna op afstand (onbekend achteraan), daarna op naam. */
export function sorteerPatrouilles(lijst) {
  const af = (p) => (p.afstandM == null ? Infinity : p.afstandM);
  return [...lijst].sort((a, b) => (b.stand === 'nu_hier') - (a.stand === 'nu_hier') || af(a) - af(b)
    || String(a.name).localeCompare(String(b.name), 'nl', { numeric: true }));
}

/**
 * Welke knoppen zie je bij deze patrouille? Alleen als de regel aan staat (J15):
 *  - "Pauze aan": de post heeft pauze, start door leiding staat aan, de klok loopt en er is nog geen pauze hier;
 *  - "Verder": de patrouille staat hier op pauze en einde door leiding staat aan;
 *  - "Was hier" (post zonder pauze): start door leiding staat aan en de patrouille is nog niet aangemeld.
 */
export function knoppenVoor(p, inst, bedienen = null) {
  const leidingStart = inst?.start?.leiding !== false, leidingEinde = inst?.einde?.leiding !== false;
  return {
    grijs: bedienen ? !bedienen.ok : false, // Q4: niet op de post → knoppen grijs (de server weigert ook met 403)
    pauzeAan: !!inst?.pauze && leidingStart && !p.pauze && p.klok === 'running',
    verder: !!p.pauze && leidingEinde,
    wasHier: !inst?.pauze && leidingStart && p.stand !== 'nu_hier',
  };
}

/** Q4: uitleg bij grijze knoppen; '' als bedienen mag. */
export function bedienTekst(b) {
  if (!b || b.ok) return '';
  const waar = b.oud || b.afstandM == null ? 'geen recente locatie' : `± ${b.afstandM} m`;
  return `Je bent niet bij deze post (${waar}). Bedienen kan alleen op de post.`;
}

/** Verzoek voor "Pauze aan" / "Was hier" (actie 'start') en "Verder" (actie 'einde'); de server zet reden 'leiding'. */
export const postPauzeVerzoek = (teamId, checkpointId, actie) =>
  ({ path: `/api/teams/${teamId}/post-pauze`, body: { actie, checkpointId } });

/** Postlogboek als tekstregels, nieuwste bovenaan. naamVan(teamId) → "Patrouille Uil". */
export function logboekRegels(logboek, naamVan, tijd = uurMin) {
  return [...logboek].sort((a, b) => b.at - a.at || (b.id ?? 0) - (a.id ?? 0)).map((b) => postBezoekRegel(b, naamVan(b.teamId), tijd));
}

/** Live: een nieuwe aan- of afmelding (socket 'postBezoek') in het logboek; andere posten en dubbele negeren. */
export function voegBezoekToe(data, b) {
  if (!data || b.checkpointId !== data.post.id || data.logboek.some((x) => x.id === b.id)) return false;
  data.logboek.unshift({ id: b.id, teamId: b.teamId, soort: b.soort, reden: b.reden, at: b.at, by: b.by });
  return true;
}

/** "Patrouille Uil" (naam krijgt "Patrouille" ervoor, tenzij die er al staat). */
export const patrouilleNaam = (name) => (/^patrouille\b/i.test(String(name ?? '')) ? String(name) : `Patrouille ${name ?? '?'}`);

const fmtAfstand = (m) => (m == null ? 'Geen locatie' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

/**
 * els: { root (dialoog), titel, info, lijst, log, sluit }. api(path, {method, body}); hub met on(evt, fn) en state.
 * Geeft { open(checkpointId), sluit() }.
 */
export function createPostscherm(els, { api, hub }) {
  let data = null, cpId = null, timer = null, herlaad = null, bezig = new Set(), fout = '';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const naamVan = (id) => patrouilleNaam(data?.patrouilles.find((p) => p.id === id)?.name ?? hub.state?.teams.get(id)?.name);

  async function laad() {
    if (cpId == null || !hub.state?.hike) return;
    const mijn = cpId;
    try {
      const d = await api(`/api/hikes/${hub.state.hike.id}/posten/${mijn}`);
      if (mijn !== cpId) return;
      data = d; render();
    } catch (e) { els.info.textContent = e.message || 'Laden mislukt'; }
  }
  const binnenkort = () => { clearTimeout(herlaad); herlaad = setTimeout(laad, 800); };

  async function actie(p, soort) {
    const sleutel = `${p.id}`;
    if (bezig.has(sleutel)) return;
    fout = ''; // de fout blijft staan tot de volgende actie
    bezig.add(sleutel); render();
    const v = postPauzeVerzoek(p.id, data.post.id, soort);
    try { await api(v.path, { method: 'POST', body: v.body }); }
    catch (e) { fout = e.message || 'Dat lukte niet'; }
    finally { bezig.delete(sleutel); await laad(); }
  }

  function knop(tekst, cls, onclick, disabled) {
    const b = el('button', `ht-btn ${cls} postscherm__knop`, tekst);
    b.type = 'button'; b.disabled = disabled; b.addEventListener('click', onclick);
    return b;
  }

  function render() {
    if (!data) return;
    const inst = data.post.instellingen;
    els.titel.textContent = data.post.naam;
    const uitleg = bedienTekst(data.bedienen);
    els.info.textContent = fout || uitleg || (inst.alleenOpLocatie
      ? `De knoppen werken alleen binnen ${inst.bedienAfstandM} m van de post. Zet "Deel mijn locatie" aan.` : '');
    els.info.classList.toggle('postscherm__fout', !!(fout || uitleg));
    els.lijst.replaceChildren(...sorteerPatrouilles(data.patrouilles).map((p) => {
      const li = el('li', `postscherm__rij postscherm__rij--${p.stand}`);
      const kop = el('div', 'postscherm__kop');
      const schijf = el('span', `ht-schijf ht-schijf--s ht-team${TEAM_LETTER[p.color] ? ` ht-team--${p.color}` : ''}`, TEAM_LETTER[p.color] ?? '');
      schijf.setAttribute('aria-hidden', 'true');
      kop.append(schijf, el('strong', 'postscherm__naam', patrouilleNaam(p.name)),
        el('span', `ht-chip postscherm__stand ${p.stand === 'nu_hier' ? 'ht-chip--goed' : p.stand === 'geweest' ? 'ht-chip--info' : 'ht-chip--rust'}`, standTekst(p)));
      const sub = el('div', 'ht-muted postscherm__sub', `${fmtAfstand(p.afstandM)}${p.pauze ? ' · klok staat stil' : ''}`);
      const k = knoppenVoor(p, inst, data.bedienen), acties = el('div', 'postscherm__acties'), druk = bezig.has(`${p.id}`) || k.grijs;
      if (k.pauzeAan) acties.append(knop('Pauze aan', 'ht-btn--primair', () => actie(p, 'start'), druk));
      if (k.verder) acties.append(knop('Verder', 'ht-btn--primair', () => actie(p, 'einde'), druk));
      if (k.wasHier) acties.append(knop('Was hier', 'ht-btn--secundair', () => actie(p, 'start'), druk));
      li.append(kop, sub);
      if (acties.childElementCount) li.append(acties);
      return li;
    }));
    const regels = logboekRegels(data.logboek, naamVan);
    els.log.replaceChildren(...(regels.length ? regels.map((r) => el('li', null, r)) : [el('li', 'ht-muted', 'Nog geen aan- of afmeldingen.')]));
  }

  hub.on('postBezoek', (b) => { if (voegBezoekToe(data, b)) { render(); binnenkort(); } });
  for (const evt of ['postPauze', 'clock', 'progress']) hub.on(evt, () => { if (cpId != null) binnenkort(); });

  function open(id) {
    cpId = Number(id); data = null; fout = '';
    els.titel.textContent = 'Post'; els.info.textContent = 'Laden…'; els.lijst.replaceChildren(); els.log.replaceChildren();
    els.root.hidden = false;
    laad();
    clearInterval(timer); timer = setInterval(laad, 15_000); // afstanden bijwerken
  }
  function sluit() { els.root.hidden = true; cpId = null; data = null; clearInterval(timer); timer = null; }
  els.sluit.addEventListener('click', sluit);
  return { open, sluit, isOpen: () => cpId != null };
}
