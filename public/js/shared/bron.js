// Ronde 5 Taak 8 (I16): label bij een checkpoint dat niet live is afgestreept. Alleen in leidingschermen; patrouilles zien dit nooit.
const LABELS = { voorstel: 'na controle', wegennet: 'via wegennet' };

/** bron van een hit (null = live) → null | 'na controle' | 'via wegennet'. */
export const bronLabel = (bron) => LABELS[bron] ?? null;
