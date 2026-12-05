// Toelichting bij een instelling achter een rond ⓘ-icoon naast de veldtitel (ronde 2, Taak 4 / F5).
import { icon } from './icons.js';

let open = null;
let volgnr = 0; // { knop, pop, opruimen } van de pop-up die nu open is (er is er altijd hoogstens één)

function sluit({ focus = false } = {}) {
  if (!open) return;
  const { knop, pop, opruimen } = open;
  open = null;
  opruimen();
  pop.remove();
  knop.setAttribute('aria-expanded', 'false');
  if (focus) knop.focus();
}

function plaats(knop, pop) {
  const r = knop.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const breed = pop.offsetWidth;
  const links = Math.max(12, Math.min(r.left + r.width / 2 - breed / 2, vw - breed - 12));
  const hoog = pop.offsetHeight;
  // Onder de knop als dat past, anders erboven; nooit buiten het scherm.
  let boven = r.bottom + 4;
  if (boven + hoog > vh - 12 && r.top - 4 - hoog >= 12) boven = r.top - 4 - hoog;
  pop.style.left = `${links}px`;
  pop.style.top = `${Math.max(12, boven)}px`;
}

function toon(knop, titel, tekst) {
  const pop = document.createElement('div');
  pop.className = 'ht-info__pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', titel);
  const kop = document.createElement('div');
  kop.className = 'ht-info__kop';
  const t = document.createElement('strong');
  t.className = 'ht-info__titel';
  t.textContent = titel;
  const kruis = document.createElement('button');
  kruis.type = 'button';
  kruis.className = 'ht-info__sluit';
  kruis.setAttribute('aria-label', 'Sluiten');
  kruis.innerHTML = icon('sluit');
  kruis.addEventListener('click', () => sluit({ focus: true }));
  kop.append(t, kruis);
  const p = document.createElement('p');
  p.className = 'ht-info__tekst';
  p.textContent = tekst;
  p.id = `ht-info-tekst-${++volgnr}`;
  pop.setAttribute('aria-describedby', p.id);
  pop.append(kop, p);
  // Direct na de knop in de DOM (position: fixed, dus niet afgeknipt): Tab-volgorde ⓘ → kruisje → volgende veld.
  knop.after(pop);
  plaats(knop, pop);

  const onPointer = (e) => { if (!pop.contains(e.target) && !knop.contains(e.target)) sluit(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); sluit({ focus: true }); } };
  const onFocus = (e) => { if (!pop.contains(e.target) && e.target !== knop) sluit(); };
  const onScroll = (e) => { if (!pop.contains(e.target)) sluit(); };
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey);
  document.addEventListener('focusin', onFocus);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', sluit);
  open = {
    knop, pop,
    opruimen: () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', sluit);
    },
  };
  knop.setAttribute('aria-expanded', 'true');
  kruis.focus();
}

/**
 * Rond ⓘ-knopje (tikdoel 48px) dat bij een tik een kleine pop-up met uitleg opent.
 * Sluit met het kruisje, een tik erbuiten of Escape (focus gaat dan terug naar de ⓘ).
 * @param {string} titel  veldtitel, ook gebruikt in aria-label "Uitleg over {titel}"
 * @param {string} tekst  korte uitleg in eenvoudige taal
 * @returns {HTMLButtonElement}
 */
export function infoKnop(titel, tekst) {
  const knop = document.createElement('button');
  knop.type = 'button';
  knop.className = 'ht-info';
  knop.setAttribute('aria-label', `Uitleg over ${titel}`);
  knop.setAttribute('aria-expanded', 'false');
  knop.setAttribute('aria-haspopup', 'dialog');
  knop.innerHTML = icon('info');
  knop.addEventListener('click', (e) => {
    e.preventDefault();
    const wasDeze = open?.knop === knop;
    sluit();
    if (!wasDeze) toon(knop, titel, tekst);
  });
  return knop;
}
