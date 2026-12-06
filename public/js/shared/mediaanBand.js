// Ronde 4 Taak 5: mediaan van een vak op de nauwkeurigheidskaart, uit de percentages per band.
// Puur (geen DOM), zodat het met node --test te testen is. Banden gelijk aan server/logic/nauwkeurigheidKaart.js.

/** Bovengrens (incl.) per band in meters; null = meer dan 50 m. */
export const BANDEN = [5, 10, 20, 50, null];
export const BAND_LABELS = ['tot 5 m', '5 tot 10 m', '10 tot 20 m', '20 tot 50 m', 'meer dan 50 m'];

/** Index van de band waarin de helft (50 %) van de metingen valt; null zonder metingen. */
export function mediaanBand(pct) {
  if (!Array.isArray(pct)) return null;
  const som = pct.reduce((t, x) => t + (Number(x) || 0), 0);
  if (!som) return null;
  let tot = 0;
  for (let i = 0; i < pct.length; i++) {
    tot += Number(pct[i]) || 0;
    if (tot >= som / 2) return i;
  }
  return pct.length - 1;
}

/** Mediaan in hele meters, lineair geïnterpoleerd binnen de mediaanband; null bij de band "meer dan 50 m" of zonder metingen. */
export function mediaanMeters(pct) {
  const i = mediaanBand(pct);
  if (i == null || BANDEN[i] == null) return null;
  const som = pct.reduce((t, x) => t + (Number(x) || 0), 0);
  const ervoor = pct.slice(0, i).reduce((t, x) => t + (Number(x) || 0), 0);
  const onder = i ? BANDEN[i - 1] : 0;
  const deel = pct[i] ? (som / 2 - ervoor) / pct[i] : 0;
  return Math.round(onder + deel * (BANDEN[i] - onder));
}

/** "± 8 m", "5 m of beter" (band 0: geen schijnprecisie) of "meer dan 50 m"; null zonder metingen. */
export function mediaanTekst(pct) {
  const i = mediaanBand(pct);
  if (i == null) return null;
  if (i === 0) return '5 m of beter';
  const m = mediaanMeters(pct);
  return m == null ? 'meer dan 50 m' : `± ${m} m`;
}

const aantal = (v) => Number(v).toLocaleString('nl-NL');

/** Tiktekst voor een vak, volgens de schakelaar ('gemeld' of 'gemeten'). */
export function vakTekst(vak, soort) {
  const staart = `${aantal(vak.n)} metingen van ${aantal(vak.p)} patrouilles`;
  const pct = vak[soort];
  const i = mediaanBand(pct);
  if (i == null) return `Nog niet gemeten langs de weg, ${staart}`;
  if (i === 0) return `5 m of beter nauwkeurig (mediaan), ${staart}`;
  const m = mediaanMeters(pct);
  return m == null ? `Minder nauwkeurig dan 50 m (mediaan), ${staart}` : `± ${m} m nauwkeurig (mediaan), ${staart}`;
}
