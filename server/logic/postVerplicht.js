// Ronde 6 Taak 8 (J11, Q6 beveiliging 2): wanneer is een verplichte post "bezocht"? Pure functie.
// Bronnen: (1) hit op de post, (2–4) aanmelding in post_bezoeken (GPS-aanwezigheid Q2, QR-scan van de post, postleiding),
// (5) override 'hit' ("Post bezocht" van leiding) of een goedgekeurd voorstel (hit met bron 'voorstel').
// Een override met een andere status ('vrijgegeven', 'rejected', …) is een bewuste keuze van leiding: dan niet bezocht.

/** cp {id, seq}; hits/overrides van het team; bezoeken: post_bezoeken (van het team). → vroegste moment of null. */
export function bezochtOp({ cp, hits = [], overrides = [], bezoeken = [] }) {
  const ov = overrides.find((o) => o.checkpointSeq === cp.seq);
  if (ov && ov.status !== 'hit') return null;
  let at = ov ? ov.at : Infinity;
  for (const h of hits) if (h.checkpointSeq === cp.seq && h.at < at) at = h.at;
  for (const b of bezoeken) if (b.checkpointId === cp.id && b.soort === 'aan' && b.at < at) at = b.at;
  return Number.isFinite(at) ? at : null;
}

/** Tekst bij het live postvoorstel voor leiding (Q6 beveiliging 5). */
export function postVoorstelTekst(v) {
  return v ? `Waarschijnlijk wel geweest (kans ${Math.round(v.kans * 100)} %, dichtstbij ${Math.round(v.afstandM)} m)`
    : 'Geen spoor bij de post gevonden.';
}

/** Q6 beveiliging 4: voorzichtige melding aan de patrouille. */
export const patrouilleTekst = (label) =>
  `We hebben jullie nog niet bij post ${label} gezien. Scan de QR-code van de post of vraag het de postleiding.`;
