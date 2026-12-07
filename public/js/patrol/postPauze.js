// Ronde 6 Taak 6 (J6–J10): teksten en aftelling voor de postpauze op het patrouillescherm. DOM-loos (test/patrol.post.test.js).
// Alle tijden zijn servertijd: `nu` is Date.now() + klokverschil met de server.

const twee = (n) => String(n).padStart(2, '0');
/** HH:MM in lokale tijd. */
export const tijdHM = (ts) => { const d = new Date(ts); return `${twee(d.getHours())}:${twee(d.getMinutes())}`; };
/** m:ss, naar boven afgerond op hele seconden. */
export function mss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${twee(s % 60)}`;
}

/** Regel in het blok: met maximale tijd een aftelling, anders "de klok staat stil". */
// "bij post …": postLabel (naam, anders het nummer); postNaam ("Post 3") alleen als terugval voor een oudere server.
const label = (p) => p.postLabel ?? p.postNaam;
export function pauzeTekst(p, nu) {
  const postNaam = label(p), { eindigtOm } = p;
  if (eindigtOm == null) return `Pauze bij post ${postNaam} — de klok staat stil`;
  return `Pauze bij post ${postNaam} — nog ${mss(eindigtOm - nu)}`;
}

/** Klokverschil uit een servertijdstip (bv. `bevestigdOp` of `serverNow`). */
export const klokVerschil = (serverTs, lokaal = Date.now()) => serverTs - lokaal;

/** Grens voor "teruggezet": het moment ligt meer dan 5 s vóór de bevestiging. */
const TERUG_MS = 5000;
const isTeruggezet = (p) => p.at != null && p.bevestigdOp != null && p.bevestigdOp - p.at > TERUG_MS;

/**
 * Wat het scherm doet bij een realtime 'postPauze'-bericht.
 * → { melding: {tekst, detail?} | null, twijfel: string | null | undefined (undefined = ongewijzigd), plus: string | null }
 */
export function verwerkPostPauze(p) {
  const naam = label(p);
  switch (p.status) {
    case 'aan': {
      const detail = isTeruggezet(p) ? `De pauze telt vanaf ${tijdHM(p.at)}, toen jullie bij post ${naam} aankwamen.` : undefined;
      return { melding: { tekst: `De klok staat stil: pauze bij post ${naam}.`, detail }, twijfel: null, plus: null };
    }
    case 'waarschuwing': {
      const min = Math.max(1, Math.round((p.eindigtOm - p.bevestigdOp) / 60000));
      return { melding: { tekst: `Over ${min} ${min === 1 ? 'minuut' : 'minuten'} loopt jullie tijd weer.` }, twijfel: undefined, plus: null };
    }
    case 'uit': {
      if (p.reden === 'weg' && isTeruggezet(p)) {
        const diff = p.bevestigdOp - p.at;
        const min = Math.round(diff / 60000);
        const wat = min <= 1 ? 'De minuut' : `De ${min} minuten`;
        return {
          melding: { tekst: `De klok loopt weer sinds ${tijdHM(p.at)}, toen jullie bij post ${naam} vertrokken. ${wat} sinds jullie vertrek telt mee.` },
          twijfel: null, plus: `+${mss(diff)} (vertrek ${tijdHM(p.at)})`,
        };
      }
      // Klok gestopt (finish, hike afgerond): geen "De klok loopt weer."; het finishscherm legt het uit.
      if (p.reden === 'klok') return { melding: null, twijfel: null, plus: null };
      // Eindreview M-d: ook een ander teruggezet einde (maximale tijd, leiding) altijd uitleggen.
      if (isTeruggezet(p)) {
        const diff = p.bevestigdOp - p.at, min = Math.round(diff / 60000), van = tijdHM(p.at);
        const toen = p.reden === 'max' ? `toen de maximale pauzetijd bij post ${naam} voorbij was` : `toen de pauze bij post ${naam} eindigde`;
        const wat = min <= 1 ? `De minuut sinds ${van} telt mee.` : `De ${min} minuten sinds ${van} tellen mee.`;
        return { melding: { tekst: `De klok loopt weer sinds ${van}, ${toen}. ${wat}` }, twijfel: null, plus: `+${mss(diff)} (sinds ${van})` };
      }
      return { melding: { tekst: 'De klok loopt weer.' }, twijfel: null, plus: null };
    }
    case 'vertrek_twijfel':
      return { melding: null, twijfel: `Vertrek bij post ${naam} gezien — we controleren het nog even.`, plus: null };
    case 'vertrek_vervalt':
      return { melding: null, twijfel: null, plus: null };
    default:
      return { melding: null, twijfel: undefined, plus: null };
  }
}
