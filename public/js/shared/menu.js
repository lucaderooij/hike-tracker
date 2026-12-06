// Eén menuknop in de kopbalk van alle leidingpagina's (ronde 2, Taak 3 / K2).
import { icon } from './icons.js';
import { closeOnOutside } from './closeOnOutside.js';

const LINKS = [
  { id: 'live', href: '/leiding.html', icoon: 'kaart', tekst: 'Live kaart' },
  { id: 'beheer', href: '/beheer.html', icoon: 'instellingen', tekst: 'Beheer' },
  { id: 'archief', href: '/archief.html', icoon: 'archief', tekst: 'Archief' },
  { id: 'nauwkeurigheid', href: '/nauwkeurigheid.html', icoon: 'locatie', tekst: 'Nauwkeurigheidskaart' },
];

/**
 * Bouwt de menuknop (drie streepjes + "Menu") achteraan in de kopbalk.
 * @param {HTMLElement} kopbalk
 * @param {{ actief: 'live'|'beheer'|'archief'|'nauwkeurigheid', schakelaars?: HTMLElement[] }} opties
 *   schakelaars: bestaande elementen (bv. Geluid, Deel mijn locatie) die onder de links in het menu worden gezet.
 * @returns {HTMLDetailsElement}
 */
export function maakMenu(kopbalk, { actief, schakelaars = [] } = {}) {
  const menu = document.createElement('details');
  menu.className = 'ht-menu';
  const knop = document.createElement('summary');
  knop.className = 'ht-menu__knop';
  knop.innerHTML = `${icon('menu')}<span>Menu</span>`;
  const lijst = document.createElement('div');
  lijst.className = 'ht-menu__lijst';
  const nav = document.createElement('nav');
  nav.className = 'ht-menu__nav';
  nav.setAttribute('aria-label', 'Pagina’s');
  for (const l of LINKS) {
    const a = document.createElement('a');
    a.href = l.href;
    a.className = 'ht-menu__link';
    a.dataset.menu = l.id;
    a.innerHTML = `${icon(l.icoon)}<span>${l.tekst}</span>`;
    if (l.id === actief) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
  lijst.append(nav);
  const extra = schakelaars.filter(Boolean);
  if (extra.length) {
    const groep = document.createElement('div');
    groep.className = 'ht-menu__schakelaars';
    for (const el of extra) { el.hidden = false; groep.append(el); }
    lijst.append(groep);
  }
  menu.append(knop, lijst);
  kopbalk.append(menu);
  closeOnOutside(menu);
  return menu;
}
