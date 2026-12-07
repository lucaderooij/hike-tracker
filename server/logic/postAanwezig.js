// Ronde 6 Taak 4 (J3a, J4a, J5, Q2, Q7): is een patrouille bij een post? Pure module, één instantie per post per patrouille.
// Elke fix gaat door het Kalman-filter van m1 (kalmanVoorspel/kalmanBijwerk uit voorstellen.js, zelfde parameters M1) → geschatte
// positie + onzekerheid σ; de kans "binnen straal R" = Φ((R − d) / σ), zoals m1 de kans van een passage berekent.
//   aangekomen: kans ≥ 0,9 binnen straalM, twee fixes op rij. at = eerste fix van die reeks. Aanvulling (DECISIONS, Taak 4): de
//               reeks wordt pas bevestigd als de geschatte snelheid in die reeks ergens ≤ STIL_MS is (de patrouille staat stil);
//               zo telt langslopen binnen de straal (bv. op 20 m) niet als aankomen. at blijft de eerste fix van de reeks.
//   weg:        kans ≤ 0,1 binnen straalM + 10 m, 60 s aan één stuk. at = laatste fix met de schatting nog binnen straalM, of (eindreview
//               I1) later: de laatste fix vóór de weg-reeks met kans > 0,1 binnen straalM + 10 m (wie in de band blijft staan, is er nog).
// bevestigdOp = moment (ts van de fix) dat de regel het zeker wist. Een gat > M1.GAP_S zonder fixes start het filter opnieuw;
// een gat zelf is nooit een reden voor "weg" (Q2: alleen fixes die ver weg liggen tellen).
import { M1, Phi, kalmanVoorspel, kalmanBijwerk } from './voorstellen.js';

// Opties uit de bankmeting (VALIDATION "Ronde 6 Taak 4"); de gebruiker kiest. Een optie invoeren = POST_OPTIE hieronder veranderen.
//   Q2: zoals goedgekeurd (at = eerste fix van de reeks met kans ≥ 0,9; stilstaan ≤ 0,6 m/s).
//   A:  aankomst terugzetten tot de eerste fix van de aaneengesloten reeks met kans ≥ 0,5.
//   B:  A + stilstaan pas bij ≤ 0,4 m/s (minder vals aangekomen bij langslopen).
export const POST_OPTIES = Object.freeze({ Q2: { KANS_TERUG: 0.9, STIL_MS: 0.6 }, A: { KANS_TERUG: 0.5, STIL_MS: 0.6 }, B: { KANS_TERUG: 0.5, STIL_MS: 0.4 } });
export const POST_OPTIE = 'Q2';
export const AANWEZIG = Object.freeze({ KANS_BIJ: 0.9, FIXES_BIJ: 2, KANS_WEG: 0.1, EXTRA_WEG_M: 10, WEG_S: 60, STIL_MS: 0.6, KANS_TERUG: 0.9,
  ...POST_OPTIES[POST_OPTIE] });
const M = 111_195;

/**
 * maakAanwezigheid({ post: { lat, lon, straalM } }) → { stap(fix), toestand, laatste }
 * stap({ lat, lon, accuracy, ts }) → null of een gebeurtenis { soort: 'aangekomen' | 'weg', at, bevestigdOp } (ts in ms).
 * Invoer: de RUWE fixes zoals ontvangen (Task 5 voert ze zo in), niet eerst door bruikbaar()/dropJumps: het filter dempt losse
 * sprongen zelf, en dropJumps kan bij een snelle echte verplaatsing een reeks fixes weggooien. De filter op nauwkeurigheid zit hier in.
 * Fixes in oplopende ts aanbieden; een oudere of gelijke ts wordt genegeerd. Fixes zonder of met accuracy > M1.MAX_ACC_M tellen niet.
 */
export function maakAanwezigheid({ post, P = M1, A = AANWEZIG }) {
  const R = post.straalM ?? 30;
  const k = Math.cos((post.lat * Math.PI) / 180);
  const xy = (lat, lon) => ({ x: (lon - post.lon) * k * M, y: (lat - post.lat) * M });
  let toestand = 'weg', fx = null, fy = null, tLaatst = null;
  let reeksStart = null, reeksN = 0, reeksStil = false, terugStart = null; // aankomen
  let wegSinds = null, laatsteBinnen = null, laatsteRuim = null; // weggaan (laatsteRuim: eindreview I1)
  let laatste = null;
  let bijVanaf = -Infinity; // zetBij: fixes van vóór dit moment (wachtrij) tellen niet voor 'weg'

  function stap(f) {
    if (!f || typeof f.accuracy !== 'number' || f.accuracy > P.MAX_ACC_M || !Number.isFinite(f.ts)) return null;
    if (tLaatst != null && f.ts <= tLaatst) return null;
    const q = xy(f.lat, f.lon), r = (P.ACC_SIGMA * Math.max(P.MIN_ACC_M, f.accuracy)) ** 2;
    if (tLaatst == null || f.ts - tLaatst > P.GAP_S * 1000) {
      fx = { x: [q.x, 0], P: [r, 0, 0, 4] }; fy = { x: [q.y, 0], P: [r, 0, 0, 4] };
      reeksStart = null; reeksN = 0; wegSinds = null; terugStart = null;
      fx = kalmanBijwerk(fx.x, fx.P, q.x, r); fy = kalmanBijwerk(fy.x, fy.P, q.y, r);
    } else {
      const dt = (f.ts - tLaatst) / 1000;
      fx = kalmanVoorspel(fx.x, fx.P, dt, P.Q); fy = kalmanVoorspel(fy.x, fy.P, dt, P.Q);
      fx = kalmanBijwerk(fx.x, fx.P, q.x, r); fy = kalmanBijwerk(fy.x, fy.P, q.y, r);
    }
    tLaatst = f.ts;
    const d = Math.hypot(fx.x[0], fy.x[0]);
    const sig = Math.max(Math.sqrt((Math.max(fx.P[0], 0) + Math.max(fy.P[0], 0)) / 2), 0.5);
    const kansBij = Phi((R - d) / sig), kansRuim = Phi((R + A.EXTRA_WEG_M - d) / sig);
    const snelheid = Math.hypot(fx.x[1], fy.x[1]);
    laatste = { ts: f.ts, d, sig, kansBij, kansRuim, snelheid };

    if (toestand === 'weg') {
      if (kansBij >= A.KANS_TERUG) { if (terugStart == null) terugStart = f.ts; } else terugStart = null;
      if (kansBij >= A.KANS_BIJ) {
        if (reeksN === 0) { reeksStart = Math.min(f.ts, terugStart ?? f.ts); reeksStil = false; }
        if (snelheid <= A.STIL_MS) reeksStil = true;
        if (++reeksN >= A.FIXES_BIJ && reeksStil) {
          toestand = 'bij'; wegSinds = null; laatsteBinnen = f.ts; reeksN = 0; terugStart = null;
          return { soort: 'aangekomen', at: reeksStart, bevestigdOp: f.ts };
        }
      } else reeksN = 0;
      return null;
    }
    if (d <= R) laatsteBinnen = Math.max(laatsteBinnen ?? f.ts, f.ts);
    if (f.ts < bijVanaf) { wegSinds = null; return null; } // oude fix uit de wachtrij: wel door het filter, niet voor 'weg'
    if (kansRuim <= A.KANS_WEG) {
      if (wegSinds == null) wegSinds = f.ts;
      if (f.ts - wegSinds >= A.WEG_S * 1000) {
        toestand = 'weg'; wegSinds = null; reeksN = 0; terugStart = null;
        return { soort: 'weg', at: Math.max(laatsteBinnen, laatsteRuim ?? -Infinity), bevestigdOp: f.ts };
      }
    } else { wegSinds = null; laatsteRuim = f.ts; } // eindreview I1: nog niet zeker weg (band R..R+10) → telt als 'bij'
    return null;
  }
  /**
   * Ronde 6 Taak 5 (uitspraak R7): de pauze begon door QR of leiding → de patrouille staat bij de post vanaf `ts`. Daarna
   * kan de gewone weg-regel hem beëindigen (at nooit vóór ts). Alleen voor pauzes van de post zelf.
   */
  function zetBij(ts) {
    toestand = 'bij'; wegSinds = null; reeksN = 0; terugStart = null;
    laatsteBinnen = Math.max(laatsteBinnen ?? ts, ts); bijVanaf = Math.max(bijVanaf, ts);
  }
  return { stap, zetBij, get toestand() { return toestand; }, get laatste() { return laatste; } };
}
