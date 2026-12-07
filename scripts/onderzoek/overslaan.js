// Ronde 5 Taak 7: uitkomst van gelopen checkpoints volgens de overslaanregel van de server (computeProgress), overgenomen uit de
// analyse van 2026-12-07. Een checkpoint is "gelopen" als de grondwaarheid 'g' is (gepasseerd ≤ 10 m, met de telefoon aan).
//   gehaald = hit; overgeslagen-goedgekeurd = skipped_approved; overgeslagen-open = skipped_open; afgekeurd = rejected; open = pending.
import { computeProgress } from '../../server/logic/progress.js';

/** Eindstatussen na alle hits ([{ seq, at }], op tijd gesorteerd, zoals statusesFrom zonder overrides). */
export function eindstatussen(aantal, hits) {
  const seqs = [...hits].sort((a, b) => a.at - b.at).map((x) => x.seq);
  return computeProgress(aantal, seqs).statuses;
}

const SOORT = { hit: 'gehaald', skipped_approved: 'overgeslagenGoedgekeurd', skipped_open: 'overgeslagenOpen', rejected: 'afgekeurd', pending: 'open' };

/** statuses + grondwaarheid per checkpoint (tekst, 'g' = gelopen) → uitkomst van de gelopen checkpoints van één wandeling. */
export function uitkomstGelopen(statuses, ws) {
  const u = { gehaald: 0, overgeslagenGoedgekeurd: 0, overgeslagenOpen: 0, afgekeurd: 0, open: 0 };
  for (let i = 0; i < statuses.length; i++) if (ws[i] === 'g') u[SOORT[statuses[i]]]++;
  return { ...u, afgekeurdGelopen: u.afgekeurd > 0 };
}

/** Optelling over wandelingen: aantallen per uitkomst en het aantal wandelingen met ≥ 1 "afgekeurd terwijl gelopen". */
export function telWandelingen(uitkomsten) {
  const t = { wandelingen: 0, metAfgekeurd: 0, gehaald: 0, overgeslagenGoedgekeurd: 0, overgeslagenOpen: 0, afgekeurd: 0, open: 0 };
  for (const u of uitkomsten) {
    t.wandelingen++; if (u.afgekeurdGelopen) t.metAfgekeurd++;
    for (const k of Object.values(SOORT)) t[k] += u[k];
  }
  return t;
}
