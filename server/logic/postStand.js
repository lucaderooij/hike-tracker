// Ronde 6 Taak 7 (J16): stand per patrouille bij één post — 'nu_hier', 'geweest' of 'nog_niet' (pure functie).
// "Nu hier" is NIET simpelweg "laatste bezoekrij = aan": een QR-bezoek zonder GPS blijft open tot GPS 'weg' ziet of de finish.
// Een open bezoek telt daarom alleen als "Nu hier" als er daarna niets anders gebeurde (zie DECISIONS, Taak 7):
//  - geen nieuwer bezoek of pauze bij een andere post;
//  - geen later checkpoint (seq > post) gehaald na het aanmelden;
//  - niet ouder dan NU_HIER_MAX_MIN minuten — behalve als de patrouille hier nu op pauze staat.

export const NU_HIER_MAX_MIN = 20;

/**
 * cp {id, seq}; teams [{id}]; bezoeken: alle post_bezoeken van de hike (oplopend); hits: Map teamId → [{checkpointSeq, at}];
 * pauzeCp: Map teamId → checkpointId van de lopende postpauze; overrides: Map teamId → [{checkpointSeq, status, at}].
 * → Map teamId → { stand, sinds, tijd }.
 * Eindreview M-e: overrides zoals bezochtOp (postVerplicht.js): 'hit' ("Post bezocht") telt als Geweest, een andere status als
 * Nog niet geweest. Alleen een lopende pauze bij deze post blijft "Nu hier" (de patrouille staat er echt).
 */
export function postStanden({ cp, teams, bezoeken, hits, pauzeCp, overrides = new Map(), t }) {
  const uit = new Map();
  for (const team of teams) {
    const eigen = bezoeken.filter((b) => b.teamId === team.id);
    const hier = eigen.filter((b) => b.checkpointId === cp.id);
    const aan = hier.findLast((b) => b.soort === 'aan') ?? null;
    const th = hits.get(team.id) ?? [];
    const pauze = pauzeCp.get(team.id) ?? null;
    let stand = 'nog_niet', sinds = null, tijd = null;
    if (pauze === cp.id) { stand = 'nu_hier'; sinds = aan?.at ?? null; tijd = sinds; }
    else if (aan && hier.at(-1).soort === 'aan') {
      const verder = pauze != null
        || eigen.some((b) => b.soort === 'aan' && b.checkpointId !== cp.id && b.at > aan.at)
        || th.some((h) => h.checkpointSeq > cp.seq && h.at > aan.at)
        || t - aan.at > NU_HIER_MAX_MIN * 60_000;
      stand = verder ? 'geweest' : 'nu_hier'; sinds = verder ? null : aan.at; tijd = aan.at;
    } else if (aan) { stand = 'geweest'; tijd = aan.at; }
    else {
      const hit = th.find((h) => h.checkpointSeq === cp.seq);
      if (hit) { stand = 'geweest'; tijd = hit.at; }
    }
    const ov = (overrides.get(team.id) ?? []).find((o) => o.checkpointSeq === cp.seq);
    if (ov && pauze !== cp.id) {
      if (ov.status !== 'hit') { stand = 'nog_niet'; sinds = null; tijd = null; }
      else if (stand === 'nog_niet') { stand = 'geweest'; tijd = ov.at; }
    }
    uit.set(team.id, { stand, sinds, tijd });
  }
  return uit;
}
