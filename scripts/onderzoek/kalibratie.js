// Ronde 4 Taak 10 (O10, optie 2): kalibratie bij de start. De patrouille staat 1 minuut stil op het (bekende) startpunt.
// Factor = gemeten spreiding ÷ mediaan gemelde nauwkeurigheid; daarna gaat accuracy × factor naar de live referentie.
// Formule, grenzen en minimum vooraf vastgelegd in docs/DECISIONS.md (ronde 4 taak 10).
import { ruisVoor } from '../simulatie/ruis.js';
import { rng } from '../vergelijk-adaptief.js';

export const KALIB = {
  DUUR_S: 60,       // 1 minuut stilstaan
  INTERVAL_S: 1,    // één fix per seconde
  MIN_FIXES: 20,    // minder bruikbare fixes → factor 1 (geen kalibratie)
  MIN: 0.5, MAX: 3, // grenzen van de factor
};

const M_PER_GRAAD = 111195;
const afstM = (a, b) => {
  const k = M_PER_GRAAD * Math.cos((b.lat * Math.PI) / 180);
  return Math.hypot((a.lat - b.lat) * M_PER_GRAAD, (a.lon - b.lon) * k);
};
const kwantiel = (xs, q) => { const s = [...xs].sort((a, b) => a - b); const p = (s.length - 1) * q, i = Math.floor(p);
  return i + 1 < s.length ? s[i] + (p - i) * (s[i + 1] - s[i]) : s[i]; };

/**
 * factor(fixes, punt): spreiding = 68e percentiel van de afstand tot het bekende startpunt (zelfde betekenis als accuracy: 68 %-straal);
 * factor = spreiding / mediaan(accuracy), begrensd op [MIN, MAX]. Minder dan MIN_FIXES fixes met accuracy → 1.
 * → { factor, spreiding, mediaanAcc, n, begrensd }
 */
export function factor(fixes, punt, K = KALIB) {
  const ok = fixes.filter((f) => Number.isFinite(f.accuracy) && f.accuracy > 0);
  if (ok.length < K.MIN_FIXES) return { factor: 1, spreiding: null, mediaanAcc: null, n: ok.length, begrensd: false };
  const spreiding = kwantiel(ok.map((f) => afstM(f, punt)), 0.68), mediaanAcc = kwantiel(ok.map((f) => f.accuracy), 0.5);
  const ruw = spreiding / mediaanAcc, f = Math.min(K.MAX, Math.max(K.MIN, ruw));
  return { factor: f, ruw, spreiding, mediaanAcc, n: ok.length, begrensd: f !== ruw };
}

/** Pas de factor toe op alle fixes (accuracy × factor, afgerond op 0,1 m). */
export const pasToe = (fixes, f) => fixes.map((x) => ({ ...x, accuracy: x.accuracy == null ? x.accuracy : Math.round(x.accuracy * f * 10) / 10 }));

/** Simulatie: 60 s stilstaan op het startpunt met het ruismodel van de klasse, eigen rng-stroom van de run. */
export function kalibratieFixes(D, { gebied, padNr, seed, klasse }, K = KALIB) {
  const p = { lat: D.route[0][0], lon: D.route[0][1] };
  const n = ruisVoor({ omgevingSoort: D.kaart.soortOp, telefoonKlasse: klasse, rng: rng('kalib', gebied, padNr, klasse, seed), straatRichting: D.straatRichting });
  const uit = [];
  for (let t = 0; t < K.DUUR_S; t += K.INTERVAL_S) { const f = n.fout(p.lat, p.lon, t); uit.push({ lat: p.lat + f.dLat, lon: p.lon + f.dLon, accuracy: n.gemeld(f) }); }
  return { fixes: uit, punt: p };
}
