// Ronde 4 Taak 3: mobiel bereik. Zonder bereik bewaart geoSender (public/js/shared/geoSender.js) de fixes in de offline buffer
// en stuurt ze later in één keer (tot 500 per batch). Hier: per fix het moment waarop de server hem ontvangt (rcv, ms).
export const UPLOAD_S = 15;           // gewone verzendronde (zoals scripts/vergelijk-adaptief.js)
export const GAT_S = [60, 900];       // een gat duurt 1–15 min
export const GAT_PER_S = 1 / 600;     // in een gevoelig gebied gemiddeld één gat per 10 min

/**
 * fixes: [{ t (s sinds start), lat, lon }] in oplopende t. gatOp(lat, lon) → true als hier gaten kunnen vallen
 * (gebied 7 overal, elders in bos). r: rng (los van de variant). t0: ms-tijd van t = 0.
 * → { rcv: [ms per fix], gaten: [{ van, tot }] (s) }
 */
export function verzendTijden(fixes, { gatOp = () => false, r, t0 }) {
  const rcv = []; const gaten = [];
  let gatTot = -Infinity, tVorige = null;
  const tik = (t) => t0 + (Math.floor(t / UPLOAD_S) + 1) * UPLOAD_S * 1000 + 1000;
  for (const f of fixes) {
    const dt = tVorige == null ? 0 : f.t - tVorige; tVorige = f.t;
    if (f.t >= gatTot && gatOp(f.lat, f.lon) && r.u() < 1 - Math.exp(-dt * GAT_PER_S)) {
      const duur = GAT_S[0] + (GAT_S[1] - GAT_S[0]) * r.u();
      gatTot = f.t + duur; gaten.push({ van: f.t, tot: gatTot });
    }
    rcv.push(f.t < gatTot ? tik(gatTot) : tik(f.t));
  }
  return { rcv, gaten };
}
