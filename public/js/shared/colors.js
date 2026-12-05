// Waarden = team-tokens uit docs/design-system/tokens.json (bewaakt door test/design.parity.test.js).
export const TEAM_COLORS = { rood: '#d7392b', geel: '#f1bd22', blauw: '#2b66d1', groen: '#3aa655', oranje: '#f07c12', paars: '#8a3fc4' };
/** Leesbare tekstkleur op elke teamkleur (WCAG ≥ 4,5). */
export const TEAM_ON = { rood: '#fff', geel: '#1b2a20', blauw: '#fff', groen: '#1b2a20', oranje: '#1b2a20', paars: '#fff' };
export const LEIDING_COLOR = '#6b7568';
export const TEAM_LETTER = { rood: 'R', geel: 'G', blauw: 'B', groen: 'Gr', oranje: 'O', paars: 'P' };
export const TEAM_NAME = { rood: 'Rood', geel: 'Geel', blauw: 'Blauw', groen: 'Groen', oranje: 'Oranje', paars: 'Paars' };
/** Vaste kleurvolgorde in de gewone modus (K10). */
export const KLEUR_VOLGORDE = ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars'];
/** Maximaal aantal patrouilles in de gewone modus (gelijk aan MAX_TEAMS op de server; bewaakt door test/vakjes.test.js). */
export const MAX_PATROUILLES = 6;
/** Maximaal aantal patrouilles in de wedstrijdmodus (gelijk aan MAX_WEDSTRIJD op de server; bewaakt door test/vakjes.test.js). */
export const MAX_WEDSTRIJD = 150;

/**
 * Vakjes van een checkpoint (K10): één gelijk vak per meedoend team, in KLEUR_VOLGORDE,
 * met de klok mee vanaf 12 uur (0°). Teams zonder bekende kleur komen achteraan (op id).
 * 1 team → één vak 0–360°; 0 teams → lege lijst (neutrale cirkel).
 * @param teams [{id, color}] · @returns [{ team, kleur, start, eind }] (graden)
 */
export function checkpointVakjes(teams) {
  const pos = (c) => { const i = KLEUR_VOLGORDE.indexOf(c); return i < 0 ? KLEUR_VOLGORDE.length : i; };
  const lijst = [...(teams ?? [])].sort((a, b) => (pos(a.color) - pos(b.color)) || (a.id - b.id));
  const n = lijst.length; const stap = n ? 360 / n : 0;
  return lijst.map((team, i) => ({ team, kleur: team.color, start: i * stap, eind: (i + 1) * stap }));
}
