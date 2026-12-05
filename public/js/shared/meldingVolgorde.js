// Volgorde van open meldingen in het tabblad Meldingen (ronde 3 Taak 8, G10/L8) en de piep-rem van de wedstrijdmodus (L7).
// Puur (geen DOM), zodat het met node --test te testen is.
import { vergelijkTeams } from '../leiding/volgorde.js';

export const VOLGORDE_KEY = 'ht_melding_volgorde';
export const VOLGORDES = [{ waarde: 'recent', label: 'Meest recent' }, { waarde: 'patrouille', label: 'Per patrouille' }];
const opslag = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** Keuze van dit apparaat: 'recent' (standaard) of 'patrouille'. */
export function meldingVolgorde(storage = opslag()) {
  try { return storage?.getItem(VOLGORDE_KEY) === 'patrouille' ? 'patrouille' : 'recent'; } catch { return 'recent'; }
}
export function zetMeldingVolgorde(v, storage = opslag()) {
  try { storage?.setItem(VOLGORDE_KEY, v === 'patrouille' ? 'patrouille' : 'recent'); } catch { /* privemodus */ }
}

/** Nieuwste eerst; gelijke tijd → hoogste id eerst (later aangemaakt). */
const nieuwsteEerst = (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.id - a.id;

/**
 * Meldingen als groepen [{team, meldingen}].
 * 'recent': één groep met team null. 'patrouille': één groep per team in vaste teamvolgorde (wedstrijd: op nummer).
 * @param teams Map teamId → team (optioneel; anders team uit de melding zelf)
 */
export function groepeerMeldingen(alerts, { volgorde = 'recent', hike, teams } = {}) {
  if (!alerts.length) return [];
  if (volgorde !== 'patrouille') return [{ team: null, meldingen: [...alerts].sort(nieuwsteEerst) }];
  const per = new Map();
  for (const a of alerts) {
    let g = per.get(a.teamId);
    if (!g) {
      const t = teams?.get(a.teamId);
      g = { team: { id: a.teamId, name: t?.name ?? a.teamName, color: t?.color ?? a.color }, meldingen: [] };
      per.set(a.teamId, g);
    }
    g.meldingen.push(a);
  }
  const cmp = vergelijkTeams(hike);
  const groepen = [...per.values()].sort((x, y) => cmp(x.team, y.team));
  for (const g of groepen) g.meldingen.sort(nieuwsteEerst);
  return groepen;
}

/** Geeft een functie die hoogstens één keer per `ms` true teruggeeft. */
export function maakPiepRem(ms = 30000, now = Date.now) {
  let laatst = -Infinity;
  return () => { const t = now(); if (t - laatst < ms) return false; laatst = t; return true; };
}
