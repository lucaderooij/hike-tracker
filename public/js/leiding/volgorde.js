// Vaste teamvolgorde en klassementsplaatsen voor het leidingscherm (ronde 2, Taak 5, F15).
// Puur (geen DOM), zodat het met node --test te testen is.

/** Kleurvolgorde in de gewone modus (K10). */
export { KLEUR_VOLGORDE } from '../shared/colors.js';
import { KLEUR_VOLGORDE } from '../shared/colors.js';

/**
 * Vergelijker voor de vaste volgorde van teams.
 * Gewone modus: op kleur (KLEUR_VOLGORDE), daarna id.
 * Wedstrijdmodus (settings.wedstrijd === true): numeriek op naam (= wedstrijdnummer; niet-numeriek achteraan),
 * dan naam (numeriek-bewust), dan id. Lexicografisch op (nummer, naam, id), dus transitief (Taak 16).
 */
export function vergelijkTeams(hike) {
  if (hike?.settings?.wedstrijd === true) {
    const nr = (t) => { const s = String(t.name ?? '').trim(); const n = Number(s); return s !== '' && Number.isFinite(n) ? n : Infinity; };
    return (a, b) => {
      const na = nr(a), nb = nr(b);
      return (na === nb ? 0 : na < nb ? -1 : 1)
        || String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { numeric: true }) || a.id - b.id;
    };
  }
  const pos = (c) => { const i = KLEUR_VOLGORDE.indexOf(c); return i < 0 ? KLEUR_VOLGORDE.length : i; };
  return (a, b) => (pos(a.color) - pos(b.color)) || a.id - b.id;
}

/** Teams in vaste volgorde (nieuwe array). */
export const sorteerTeams = (teams, hike) => [...teams].sort(vergelijkTeams(hike));

/**
 * Klassementsplaats per team-id: alleen gefinishte teams krijgen een plaats, op eindtijd (laagste eerst).
 * Gelijke eindtijd → gelijke plaats ("2e, 2e, 4e"). Teams zonder plaats ontbreken in de Map.
 * @param teams [{id, status}] · @param eindtijd (team) => ms
 */
export function plaatsen(teams, eindtijd) {
  const klaar = teams.filter((t) => t.status === 'finished').map((t) => ({ id: t.id, ms: eindtijd(t) })).sort((a, b) => a.ms - b.ms);
  const uit = new Map();
  klaar.forEach((t, i) => uit.set(t.id, i > 0 && t.ms === klaar[i - 1].ms ? uit.get(klaar[i - 1].id) : i + 1));
  return uit;
}
