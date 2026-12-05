// Eén manier om meldingen te tonen (ronde 2, Taak 2, F6/F23): toast met sluitkruisje, sluit vanzelf na
// meldingDuur() (standaard 30 s), timer pauzeert bij hover/focus. Timerlogica is DOM-loos (test/ui.melding.test.js).
import { TEAM_LETTER } from './colors.js';
import { icon } from './icons.js';

export const DUUR_KEY = 'ht_melding_duur';
export const DUUR_STANDAARD = 30000;
/** Keuzes voor de leiding (F23); ms null = niet automatisch sluiten. */
export const DUUR_KEUZES = [
  { ms: 10000, label: '10 s' }, { ms: 30000, label: '30 s' }, { ms: 60000, label: '1 min' },
  { ms: 120000, label: '2 min' }, { ms: 300000, label: '5 min' }, { ms: null, label: 'Niet automatisch' },
];

const opslag = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** Gekozen duur in ms, of null (= alleen sluiten met het kruisje). */
export function meldingDuur(storage = opslag()) {
  try {
    const v = storage?.getItem(DUUR_KEY);
    if (v == null) return DUUR_STANDAARD;
    if (v === 'uit') return null;
    const n = Number(v);
    return DUUR_KEUZES.some((k) => k.ms === n) ? n : DUUR_STANDAARD;
  } catch { return DUUR_STANDAARD; }
}
export function zetMeldingDuur(ms, storage = opslag()) {
  try { storage?.setItem(DUUR_KEY, ms == null ? 'uit' : String(ms)); } catch { /* privemodus */ }
}

const echteKlok = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (i) => clearTimeout(i), now: () => Date.now() };

/** Aftel-timer met pauzeren per reden ('hover', 'focus'). duurMs null = nooit aflopen. */
export function maakMeldingTimer({ duurMs, onAfloop, klok = echteKlok }) {
  let rest = duurMs, start = 0, id = null, klaar = false;
  const redenen = new Set();
  const loop = () => {
    if (klaar || rest == null || redenen.size) return;
    start = klok.now();
    id = klok.setTimeout(() => { id = null; klaar = true; onAfloop(); }, rest);
  };
  loop();
  return {
    pauzeer(reden) {
      if (klaar) return;
      if (!redenen.size && id != null) { klok.clearTimeout(id); id = null; rest = Math.max(0, rest - (klok.now() - start)); }
      redenen.add(reden);
    },
    hervat(reden) {
      if (!redenen.delete(reden)) return;
      loop();
    },
    stop() { klaar = true; if (id != null) klok.clearTimeout(id); id = null; },
  };
}

/** Max. zichtbare meldingen; de oudste gaat eerst weg. Gelijke tekst+soort vervangt de vorige (geen dubbele). */
export const MAX_ZICHTBAAR = 3;
export function maakStapel(max = MAX_ZICHTBAAR) {
  let lijst = [];
  return {
    /** Voegt item { sleutel } toe; geeft de items terug die gesloten moeten worden. */
    voegToe(item) {
      const weg = lijst.filter((x) => x.sleutel === item.sleutel);
      lijst = lijst.filter((x) => x.sleutel !== item.sleutel);
      lijst.push(item);
      while (lijst.length > max) weg.push(lijst.shift());
      return weg;
    },
    verwijder(item) { lijst = lijst.filter((x) => x !== item); },
    get aantal() { return lijst.length; },
  };
}

/** Herhaal-onderdrukking per sleutel: dezelfde tekst niet opnieuw tonen tot de toestand wisselt of leeg wordt. */
export function maakHerhaalFilter() {
  const laatst = new Map();
  return {
    /** true = tonen. Lege tekst wist de sleutel (toestand voorbij). */
    moetTonen(sleutel, tekst) {
      if (!tekst) { laatst.delete(sleutel); return false; }
      if (laatst.get(sleutel) === tekst) return false;
      laatst.set(sleutel, tekst); return true;
    },
    vergeet(sleutel) { laatst.delete(sleutel); },
  };
}

const stapel = maakStapel();

function gebied() {
  let box = document.getElementById('ht-meldingen');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ht-meldingen'; box.className = 'ht-meldingen';
    box.setAttribute('aria-live', 'polite'); box.setAttribute('aria-relevant', 'additions');
    document.body.append(box);
  }
  return box;
}

/**
 * Toont een melding bovenaan het scherm.
 * @param {{ tekst: string, soort?: 'info'|'fout'|'succes'|'team', team?: { color?: string, letter?: string },
 *   duurMs?: number|null, actie?: { label: string, onClick: (e: Event) => void }, detail?: string }} opts
 * @returns {{ sluit(): void }}
 */
export function toonMelding({ tekst, soort = 'info', team, duurMs = meldingDuur(), actie, detail } = {}) {
  const box = document.createElement('div');
  const kleur = soort === 'team' && TEAM_LETTER[team?.color] ? ` ht-team ht-team--${team.color}` : '';
  box.className = `ht-toast ht-toast--nieuw ht-toast--${soort}${kleur}`;
  if (soort === 'team') {
    const s = document.createElement('span'); s.className = 'ht-schijf';
    s.textContent = team?.letter ?? TEAM_LETTER[team?.color] ?? ''; s.setAttribute('aria-hidden', 'true');
    box.append(s);
  } else {
    const ic = document.createElement('span'); ic.className = 'ht-toast__icoon';
    ic.innerHTML = icon(soort === 'fout' ? 'waarschuwing' : soort === 'succes' ? 'vink' : 'bel');
    box.append(ic);
  }
  const t = document.createElement('div'); t.className = 'ht-toast__tekst'; t.textContent = tekst;
  if (detail) { const s = document.createElement('small'); s.textContent = detail; t.append(s); }
  box.append(t);
  let timer;
  const item = { sleutel: `${soort}|${tekst}` };
  const sluit = () => { timer?.stop(); box.remove(); stapel.verwijder(item); };
  item.sluit = sluit;
  if (actie) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ht-btn ht-btn--secundair ht-btn--klein ht-toast__actie';
    b.textContent = actie.label;
    b.addEventListener('click', (e) => { actie.onClick?.(e); });
    box.append(b);
  }
  const x = document.createElement('button'); x.type = 'button'; x.className = 'ht-toast__sluit';
  x.setAttribute('aria-label', 'Sluiten'); x.innerHTML = icon('sluit');
  x.addEventListener('click', sluit);
  box.append(x);
  for (const oud of stapel.voegToe(item)) oud.sluit?.();
  gebied().append(box);
  timer = maakMeldingTimer({ duurMs, onAfloop: sluit });
  // Alleen een echte muis pauzeert (een tik op touch geeft anders een eeuwige pauze).
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') timer.pauzeer('hover'); });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') timer.hervat('hover'); });
  // Alleen toetsenbordfocus pauzeert (:focus-visible); focus na een tik niet.
  box.addEventListener('focusin', (e) => { if (e.target.matches?.(':focus-visible')) timer.pauzeer('focus'); });
  box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget)) timer.hervat('focus'); });
  return { sluit, element: box };
}

// Live-gebied al bij het laden maken: schermlezers melden alleen wijzigingen in een gebied dat al bestond.
if (globalThis.document?.body) gebied();
