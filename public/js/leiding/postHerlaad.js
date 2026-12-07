// Eindreview ronde 6 (I2): na een post-event alleen de postvelden van /live bijwerken — geen /tracks, geen kaart-reset.
// DOM-loos (test/leiding.postHerlaad.test.js).

/** Deze statussen veranderen niets aan postHier, postPauze of postPauzeMs: geen herlaad. */
const STIL = new Set(['vertrek_twijfel', 'vertrek_vervalt', 'waarschuwing']);
export const moetPostHerladen = (evt, m) => evt === 'postBezoek' || (evt === 'postPauze' && !STIL.has(m?.status));

const VELDEN = ['postPauze', 'postHier', 'postPauzeMs'];
/** Zet de postvelden uit een verse /live-lijst op de bekende teams. → teams die veranderden. */
export function pasPostVeldenToe(teams, liveTeams) {
  const anders = [];
  for (const lt of liveTeams ?? []) {
    const t = teams.get(lt.id);
    if (!t) continue;
    if (VELDEN.some((k) => JSON.stringify(t[k] ?? null) !== JSON.stringify(lt[k] ?? null))) {
      for (const k of VELDEN) t[k] = lt[k] ?? null;
      anders.push(t);
    }
  }
  return anders;
}

/** Gedrosselde lichte herlaad: haalLive() → /live-antwoord, pasToe(live). */
export function maakPostHerlaad({ haalLive, pasToe, wachtMs = 2000, zetTimer = setTimeout, wisTimer = clearTimeout }) {
  let timer = null;
  return {
    later() {
      wisTimer(timer);
      timer = zetTimer(async () => {
        timer = null;
        try { const live = await haalLive(); if (live) pasToe(live); } catch (e) { console.error(e); }
      }, wachtMs);
    },
  };
}
