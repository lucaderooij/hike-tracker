// Ronde 6 Taak 5 (J2–J4, J9, Q1–Q3, Q5, Q7, Q8): de klok van een patrouille automatisch pauzeren bij een post.
// Een postpauze is een gewone klokpauze (pause/resume in clock_events) met by = 'post:<checkpointId>' (Q1).
//  - Start: GPS (aanwezigheid uit Taak 4), QR-scan van de post of leiding; alleen als die regel aan staat en de klok loopt.
//  - Einde: weglopen (GPS), leiding, maximale tijd; alleen een pauze die de post zelf startte. Stopt of finisht de klok
//    tijdens een postpauze, dan sluit de service hem netjes (af, reden 'klok') zonder klokevent.
//  - Q7: hoogstens één automatische pauze (gps/qr) per post per patrouille; leiding kan altijd opnieuw.
//  - GPS-tijden zijn teruggezet (Task 4), maar nooit vóór het laatste klokevent van die patrouille.
// Welke post een pauze heeft, volgt uit de klokevents (blijft dus goed na een herstart). In het geheugen staan alleen de
// aanwezigheid per (team, post), de verstuurde waarschuwingen en de twijfel bij vertrek (zie DECISIONS, Taak 5).
import { clockState } from '../logic/clock.js';
import { normaliseerPost } from '../logic/post.js';
import { maakAanwezigheid, AANWEZIG } from '../logic/postAanwezig.js';
import { M1 } from '../logic/voorstellen.js';
const VERS_FIX_MS = 120_000;
const LOOP_MS = 1.5;
import { postStanden } from '../logic/postStand.js';
import { haversineM } from '../geo/geo.js';
import { teamVoortgang, controleerVerplicht, verplichtePosten } from './postVerplicht.js';

/** Q10: een leidinglocatie telt voor bedienen op de post hoogstens zo lang. */
export const BEDIEN_LOCATIE_MAX_MS = 2 * 60_000;
export const NIET_BIJ_POST = 'Je bent niet bij deze post';

export const POST_MELDING_MIN = 30;
export const POST_WAARSCHUW_STANDAARD = 2;
const AUTO = new Set(['gps', 'qr']);
const START_REGEL = { gps: 'gps', qr: 'qr', leiding: 'leiding' };
const EINDE_REGEL = { weg: 'weglopen', leiding: 'leiding', max: null, klok: null };

/** Naam van een post voor patrouille en leiding: de ingestelde naam, anders "Post <nummer>" (seq + 1). */
export const postNaamVan = (cp) => cp?.postInstellingen?.naam || `Post ${(cp?.seq ?? 0) + 1}`;
export const postLabel = (cp) => cp?.postInstellingen?.naam || String((cp?.seq ?? 0) + 1); // "… bij post Knopen" / "… bij post 2"
const instVan = (cp) => { try { return normaliseerPost(cp.postInstellingen ?? {}); } catch { return normaliseerPost({}); } };
const sorted = (events) => [...events].sort((a, b) => a.at - b.at);

/** Lopende postpauze uit de klokevents: { checkpointId, sinds } of null. */
export function postPauzeUitKlok(events, t) {
  if (clockState(events, t).status !== 'paused') return null;
  const p = sorted(events).findLast((e) => e.type === 'pause');
  const m = /^post:(\d+)$/.exec(p?.by ?? '');
  return m ? { checkpointId: Number(m[1]), sinds: p.at } : null;
}

/**
 * Laatste postpauze uit de klokevents (ook als hij al voorbij is): { checkpointId, sinds, eind, eindType, eindBy } of null.
 * eind = eerstvolgende resume/stop na de pauze (null = loopt nog).
 */
export function laatstePostpauze(events) {
  const s = sorted(events);
  let i = s.length - 1;
  while (i >= 0 && !(s[i].type === 'pause' && /^post:\d+$/.test(s[i].by ?? ''))) i--; // laatste POSTpauze, ook vóór een handmatige
  const m = i >= 0 ? /^post:(\d+)$/.exec(s[i].by ?? '') : null;
  if (!m) return null;
  const e = s.slice(i + 1).find((x) => x.type === 'resume' || x.type === 'stop');
  return { checkpointId: Number(m[1]), sinds: s[i].at, eind: e?.at ?? null, eindType: e?.type ?? null, eindBy: e?.by ?? null };
}

export function createPostPauze({ repo, realtime, now = Date.now }) {
  const aanwezig = new Map(); // `${teamId}:${cpId}` -> { inst, sleutel, twijfel }
  const gewaarschuwd = new Set(); // `${teamId}:${sinds}`
  // Ronde 6 Taak 7: elke aan- of afmelding ook live naar de leiding (postlogboek en stand op het postscherm).
  const insertBezoek = (b) => {
    const id = repo.insertPostBezoek(b);
    realtime?.emitPostBezoek?.(b.hikeId, { id, hikeId: b.hikeId, teamId: b.teamId, checkpointId: b.checkpointId, soort: b.soort,
      reden: b.reden ?? null, at: b.at, by: b.by ?? null });
    return id;
  };

  const teamEnHike = (teamId) => {
    const team = repo.getTeam(Number(teamId));
    return { team, hike: team && repo.getHike(team.hikeId) };
  };
  const postVan = (hike, cpId) => {
    const cp = repo.listCheckpoints(hike.id).find((c) => c.id === Number(cpId));
    return cp?.post ? cp : null;
  };
  const bezoeken = (hikeId, teamId, cpId) =>
    repo.listPostBezoeken(hikeId).filter((b) => b.teamId === teamId && b.checkpointId === cpId);
  const isOpen = (hikeId, teamId, cpId) => bezoeken(hikeId, teamId, cpId).at(-1)?.soort === 'aan';
  // Q7: een automatische pauze bij deze post staat in het logboek (blijft na een herstart).
  const hadAuto = (hikeId, teamId, cpId) => repo.listLog(hikeId)
    .some((l) => l.action === 'post.pauze' && l.detail?.teamId === teamId && l.detail?.checkpointId === cpId && AUTO.has(l.detail?.reden));
  const laatsteKlokAt = (events) => events.reduce((m, e) => Math.max(m, e.at), -Infinity);
  const waarschuwMin = (hike) => hike.settings?.postWaarschuwMin ?? POST_WAARSCHUW_STANDAARD;

  function stuur(hike, team, cp, status, { reden = null, eindigtOm = null, at, t }) {
    const p = { teamId: team.id, checkpointId: cp?.id ?? null, postNaam: cp ? postNaamVan(cp) : null, postLabel: cp ? postLabel(cp) : null, status, reden,
      eindigtOm, at, bevestigdOp: t };
    realtime?.emitPostPauze?.(hike.id, team.id, p);
  }
  const eindigtOmVan = (cp, sinds) => { const m = instVan(cp).maxMin; return m == null ? null : sinds + m * 60_000; };

  /** Huidige postpauze voor GET /api/patrol/status: { postNaam, sinds, eindigtOm } of null. */
  function status(teamId, t = now()) {
    const { hike } = teamEnHike(teamId);
    if (!hike) return null;
    const pp = postPauzeUitKlok(repo.listClockEvents(Number(teamId)), t);
    if (!pp) return null;
    const cp = repo.listCheckpoints(hike.id).find((c) => c.id === pp.checkpointId);
    return { checkpointId: pp.checkpointId, postNaam: postNaamVan(cp), postLabel: cp ? postLabel(cp) : null, sinds: pp.sinds, eindigtOm: cp ? eindigtOmVan(cp, pp.sinds) : null };
  }

  /**
   * Start de pauze bij post `checkpointId`. reden 'gps' | 'qr' | 'leiding'. opts.at = teruggezet moment (GPS).
   * Schrijft altijd een aanmelding in post_bezoeken (als er nog geen open bezoek is); pauzeert alleen als de post pauze heeft,
   * de start-regel aan staat, de klok loopt en (gps/qr) er nog geen automatische pauze bij deze post was.
   * → { ok, gepauzeerd, reden? }
   */
  function start(teamId, checkpointId, { reden, at: atIn, pos = null } = {}, by = null) {
    const { team, hike } = teamEnHike(teamId);
    if (!team || !hike || hike.status !== 'active') return { ok: false, gepauzeerd: false, reden: 'niet_actief' };
    const cp = postVan(hike, checkpointId);
    if (!cp || !START_REGEL[reden]) return { ok: false, gepauzeerd: false, reden: 'geen_post' };
    const t = now(), inst = instVan(cp);
    let uit = { ok: true, gepauzeerd: false }, at = t, clock = null;
    repo.transaction(() => {
      const events = repo.listClockEvents(team.id);
      at = Math.max(atIn ?? t, laatsteKlokAt(events));
      if (!Number.isFinite(at)) at = atIn ?? t;
      const status = clockState(events, t).status;
      let waarom = null;
      if (postPauzeUitKlok(events, t)?.checkpointId === cp.id) waarom = 'al_op_pauze';
      else if (!inst.pauze) waarom = 'geen_pauze';
      else if (!inst.start[START_REGEL[reden]]) waarom = 'regel_uit';
      else if (status !== 'running') waarom = 'klok_loopt_niet';
      else if (AUTO.has(reden) && hadAuto(hike.id, team.id, cp.id)) waarom = 'al_gepauzeerd';
      // Uitspraak R7: QR-scan terwijl een verse fix (≤ 2 min) duidelijk buiten de post ligt (> straalM + EXTRA_WEG_M) → geen
      // pauze (anders eindigt hij nooit), wel een bezoek. Geen verse fix (telefoon zonder GPS, B2) → pauze zoals altijd.
      else if (reden === 'qr' && duidelijkBuiten(team.id, cp, inst, t, pos)) waarom = 'ver_weg';
      const open = isOpen(hike.id, team.id, cp.id);
      // Fixronde 1: leiding meldt alleen echt aan (pauze gestart, of bezoek bevestigd bij een post zonder pauze); een geweigerde
      // leidingstart schrijft niets. GPS en QR zijn echte waarnemingen: die tellen altijd als bezoek.
      if ((reden === 'leiding' && waarom === 'geen_pauze') || waarom === 'ver_weg') {
        if (!open) {
          insertBezoek({ hikeId: hike.id, teamId: team.id, checkpointId: cp.id, soort: 'aan', reden, at: t, by });
          insertBezoek({ hikeId: hike.id, teamId: team.id, checkpointId: cp.id, soort: 'af', reden, at: t, by });
        }
        uit = { ok: true, gepauzeerd: false, bezocht: true, reden: waarom };
        // Eindreview I3: afstand meegeven, zodat de scan als "scan op afstand" bij leiding komt.
        if (waarom === 'ver_weg') { const f = fixVoor(team.id, t, pos); if (f) uit.afstandM = Math.round(haversineM(f, cp)); }
        return;
      }
      if (!open && waarom !== 'al_op_pauze' && (!waarom || reden !== 'leiding')) {
        insertBezoek({ hikeId: hike.id, teamId: team.id, checkpointId: cp.id, soort: 'aan', reden, at: waarom ? (atIn ?? t) : at, by });
      }
      if (waarom) { uit = { ok: true, gepauzeerd: false, reden: waarom, klok: status }; return; }
      repo.insertClockEvent({ teamId: team.id, type: 'pause', at, by: `post:${cp.id}` });
      repo.log(hike.id, by ?? `post:${cp.id}`, 'post.pauze', { teamId: team.id, checkpointId: cp.id, postNaam: postLabel(cp), reden, at }, t);
      uit = { ok: true, gepauzeerd: true };
    });
    // Ronde 6 Taak 8: een aanmelding bij een verplichte post kan wachtende checkpoints weer laten tellen (ook een late QR-scan).
    if (repo.listPostBezoeken(hike.id).some((b) => b.teamId === team.id && b.checkpointId === cp.id && b.soort === 'aan')
      && verplichtePosten([cp]).length) {
      const cps = repo.listCheckpoints(hike.id);
      realtime?.emitProgress?.(hike.id, { teamId: team.id, ...teamVoortgang(repo, team, cps) });
      controleerVerplicht({ repo, realtime, teamId: team.id, t });
    }
    // Uitspraak R7: een pauze door QR of leiding zet de aanwezigheid op 'bij', zodat weglopen (GPS) hem kan beëindigen.
    if (uit.gepauzeerd && reden !== 'gps') aanwezigVoor(team.id, cp, inst).m.zetBij(at);
    if (uit.gepauzeerd) {
      clock = clockState(repo.listClockEvents(team.id), t);
      realtime?.emitClock(hike.id, team.id, clock);
      stuur(hike, team, cp, 'aan', { reden, eindigtOm: eindigtOmVan(cp, at), at, t });
    }
    return { ...uit, at, clock };
  }

  /**
   * Beëindigt de lopende postpauze. reden 'weg' | 'leiding' | 'max' | 'klok'. Een handmatige pauze (by zonder 'post:')
   * wordt nooit beëindigd. opts.at = teruggezet moment (weglopen) of het einde van de maximale tijd.
   */
  function einde(teamId, { reden, at: atIn } = {}, by = null) {
    const { team, hike } = teamEnHike(teamId);
    if (!team || !hike || !(reden in EINDE_REGEL)) return { ok: false, reden: 'ongeldig' };
    if (reden === 'klok') { sync(team.id); return { ok: true }; } // de klok zelf is al gestopt: alleen netjes sluiten
    const t = now();
    const pp = postPauzeUitKlok(repo.listClockEvents(team.id), t);
    if (!pp) return { ok: false, reden: 'geen_postpauze' };
    const cp = repo.listCheckpoints(hike.id).find((c) => c.id === pp.checkpointId);
    const regel = EINDE_REGEL[reden];
    if (cp && regel && !instVan(cp).einde[regel]) return { ok: false, reden: 'regel_uit' };
    let at = t;
    repo.transaction(() => {
      const events = repo.listClockEvents(team.id);
      at = Math.max(atIn ?? t, laatsteKlokAt(events));
      repo.insertClockEvent({ teamId: team.id, type: 'resume', at, by: `post:${pp.checkpointId}` });
      insertBezoek({ hikeId: hike.id, teamId: team.id, checkpointId: pp.checkpointId, soort: 'af', reden, at, by });
      repo.log(hike.id, by ?? `post:${pp.checkpointId}`, 'post.einde', { teamId: team.id, checkpointId: pp.checkpointId,
        postNaam: postLabel(cp), reden, at }, t);
    });
    const clock = clockState(repo.listClockEvents(team.id), t);
    realtime?.emitClock(hike.id, team.id, clock);
    stuur(hike, team, cp, 'uit', { reden, at, t });
    return { ok: true, at, clock };
  }

  /**
   * Na elke klokwijziging buiten deze service (stop, finish, hike afronden, Hervat door leiding). Afgeleid uit de opgeslagen
   * bezoeken en klokevents (dus ook goed na een herstart): klok gestopt → elk open bezoek van de patrouille dicht met 'klok';
   * postpauze beëindigd met de gewone Hervat-knop → dat bezoek dicht met 'leiding'. Stuurt 'uit' als er een postpauze stopte.
   * Nooit een klokevent.
   */
  function sync(teamId, t = now(), hikeIn = null) {
    const id = Number(teamId);
    const team = repo.getTeam(id);
    const hike = hikeIn ?? (team && repo.getHike(team.hikeId));
    if (!team || !hike) return;
    const events = repo.listClockEvents(id);
    const klok = clockState(events, t);
    const lp = laatstePostpauze(events);
    const alle = repo.listPostBezoeken(hike.id).filter((b) => b.teamId === id);
    // Open bezoek per post: de laatste rij is een 'aan' → { aanAt }. Na het sluiten is de laatste rij 'af', dus een tweede
    // sync schrijft niets (idempotent, Fixronde 2).
    const open = new Map();
    for (const b of alle) if (b.soort === 'aan') open.set(b.checkpointId, b.at); else open.delete(b.checkpointId);
    const sluit = (cpId, reden, at) => {
      if (!open.has(cpId)) return false;
      insertBezoek({ hikeId: hike.id, teamId: id, checkpointId: cpId, soort: 'af', reden, at: Math.max(at, open.get(cpId)), by: 'klok' });
      return true;
    };
    const uitVoor = (cpId, reden, at) => {
      const cp = repo.listCheckpoints(hike.id).find((c) => c.id === cpId);
      stuur(hike, team, cp, 'uit', { reden, at, t });
    };
    if (klok.status === 'finished') {
      // Gestopt: elk open bezoek dicht (een bezoek van ná de stop op zijn eigen aan-moment, zodat het niet open blijft).
      // 'uit' alleen voor het bezoek van de postpauze die door deze stop eindigde.
      for (const [c, aanAt] of [...open]) {
        const vanPauze = lp?.eindType === 'stop' && lp.eind === klok.finishedAt && c === lp.checkpointId && aanAt <= lp.eind;
        if (sluit(c, 'klok', klok.finishedAt) && vanPauze) uitVoor(c, 'klok', klok.finishedAt);
      }
      return;
    }
    // Hervat door leiding: alleen het bezoek dat al open was tijdens die postpauze (aan ≤ einde); een later bezoek blijft open.
    if (lp?.eindType === 'resume' && !/^post:/.test(lp.eindBy ?? '') && open.has(lp.checkpointId) && open.get(lp.checkpointId) <= lp.eind) {
      sluit(lp.checkpointId, 'leiding', lp.eind);
      uitVoor(lp.checkpointId, 'leiding', lp.eind);
    }
  }

  /**
   * Na het opslaan van fixes (tracking, dezelfde fixes als het live volgen): aanwezigheid per post bijwerken.
   * 'aangekomen' → start (reden 'gps', teruggezet moment); 'weg' → einde (reden 'weg') of alleen een afmelding.
   */
  /**
   * Uitspraak R7 (fixronde 1): ligt de patrouille bij een QR-scan duidelijk buiten de post? Positie van de scan zelf, anders de
   * laatste fix van ≤ 2 min oud. Duidelijk buiten = afstand − accuracy − LOOP_MS · leeftijd > straalM + EXTRA_WEG_M
   * (LOOP_MS = 1,5 m/s: stevig doorlopen; zo krijgt een patrouille die net is aangekomen met een oude fix toch zijn pauze).
   * Zonder bruikbare accuracy: niet duidelijk buiten.
   */
  const fixVoor = (teamId, t, pos) => (pos && Number.isFinite(pos.lat) && Number.isFinite(pos.lon) ? { ...pos, ts: t } : repo.lastFix(teamId));
  function duidelijkBuiten(teamId, cp, inst, t, pos) {
    const f = fixVoor(teamId, t, pos);
    if (!f || typeof f.accuracy !== 'number' || f.accuracy > M1.MAX_ACC_M || t - f.ts > VERS_FIX_MS) return false;
    const marge = f.accuracy + LOOP_MS * Math.max(0, t - f.ts) / 1000;
    return haversineM(f, cp) - marge > inst.straalM + AANWEZIG.EXTRA_WEG_M;
  }

  const aanwezigVoor = (teamId, cp, inst = instVan(cp)) => {
    const sleutel = `${teamId}:${cp.id}`;
    const plek = `${cp.lat}:${cp.lon}:${inst.straalM}`;
    let a = aanwezig.get(sleutel);
    if (!a || a.plek !== plek) { a = { plek, m: maakAanwezigheid({ post: { lat: cp.lat, lon: cp.lon, straalM: inst.straalM } }), twijfel: false }; aanwezig.set(sleutel, a); }
    return a;
  };

  function verwerkFixes(team, hike, fixes) {
    if (!fixes?.length || hike?.status !== 'active') return;
    const posten = repo.listCheckpoints(hike.id).filter((c) => c.post);
    for (const cp of posten) {
      const inst = instVan(cp);
      const a = aanwezigVoor(team.id, cp, inst);
      for (const f of fixes) {
        const ev = a.m.stap(f);
        if (ev?.soort === 'aangekomen') { a.twijfel = false; start(team.id, cp.id, { reden: 'gps', at: ev.at }, 'gps'); continue; }
        if (ev?.soort === 'weg') { a.twijfel = false; vertrokken(team, hike, cp, inst, ev); continue; }
        twijfelBij(team, hike, cp, a);
      }
    }
  }

  function vertrokken(team, hike, cp, inst, ev) {
    const pp = postPauzeUitKlok(repo.listClockEvents(team.id), now());
    if (pp?.checkpointId === cp.id && inst.einde.weglopen) { einde(team.id, { reden: 'weg', at: ev.at }, 'gps'); return; }
    if (pp?.checkpointId === cp.id) return; // weglopen staat uit: blijft gepauzeerd, geen melding (er was ook geen twijfel)
    if (pp?.checkpointId !== cp.id && isOpen(hike.id, team.id, cp.id)) {
      insertBezoek({ hikeId: hike.id, teamId: team.id, checkpointId: cp.id, soort: 'af', reden: 'weg', at: ev.at, by: 'gps' });
    }
  }

  // Q2: tussen de eerste fix buiten de post en het bevestigde vertrek (~60 s) ziet de patrouille "we controleren het nog even".
  function twijfelBij(team, hike, cp, a) {
    const l = a.m.laatste;
    if (a.m.toestand !== 'bij' || !l) { a.twijfel = false; return; }
    const buiten = l.kansRuim <= AANWEZIG.KANS_WEG;
    if (buiten === a.twijfel) return;
    const pp = postPauzeUitKlok(repo.listClockEvents(team.id), now());
    a.twijfel = buiten;
    if (pp?.checkpointId !== cp.id || !instVan(cp).einde.weglopen) return;
    stuur(hike, team, cp, buiten ? 'vertrek_twijfel' : 'vertrek_vervalt', { at: l.ts, t: now() });
  }

  /** alertLoop: maximale tijd, waarschuwing vóór het einde, melding na 30 min zonder einde-regel. */
  function tick(hike, team, t = now()) {
    sync(team.id, t, hike);
    const pp = postPauzeUitKlok(repo.listClockEvents(team.id), t);
    if (!pp) return;
    const cp = repo.listCheckpoints(hike.id).find((c) => c.id === pp.checkpointId);
    if (!cp) return;
    const eindigtOm = eindigtOmVan(cp, pp.sinds);
    if (eindigtOm != null) {
      if (t >= eindigtOm) { einde(team.id, { reden: 'max', at: eindigtOm }, 'max'); return; }
      const sleutel = `${team.id}:${pp.sinds}`;
      if (t >= eindigtOm - waarschuwMin(hike) * 60_000 && !gewaarschuwd.has(sleutel)) {
        gewaarschuwd.add(sleutel);
        stuur(hike, team, cp, 'waarschuwing', { eindigtOm, at: pp.sinds, t });
      }
      return;
    }
    // Review Focus 1: geen maximale tijd → na 30 min een melding aan leiding (één keer per pauze, ook na een herstart).
    if (t - pp.sinds < POST_MELDING_MIN * 60_000) return;
    let alert = null;
    repo.transaction(() => {
      if (repo.maxAlertN(team.id, pp.sinds, 'post_pauze') >= 1) return;
      const id = repo.insertAlert({ teamId: team.id, refAt: pp.sinds, n: 1, createdAt: t, kind: 'post_pauze' });
      const postNaam = postNaamVan(cp);
      alert = { id, teamId: team.id, teamName: team.name, color: team.color, kind: 'post_pauze', minutes: POST_MELDING_MIN,
        checkpointId: cp.id, postNaam, tekst: `Patrouille ${team.name} staat al ${POST_MELDING_MIN} minuten op pauze bij post ${postLabel(cp)}`, createdAt: t };
    });
    if (alert) realtime?.emitAlert(hike.id, alert);
  }

  /**
   * Q10 (J15): mag leiding `naam` deze post bedienen? null = ja, anders de fouttekst. Met "Alleen bedienen op de post" aan
   * moet de laatste leidinglocatie bestaan, hoogstens 2 min oud zijn en binnen bedienAfstandM van de post liggen.
   * actie 'einde' zonder checkpointId → de post van de lopende postpauze van de patrouille.
   */
  function bedienFout(teamId, { actie, checkpointId } = {}, naam, t = now()) {
    const { team, hike } = teamEnHike(teamId);
    if (!team || !hike) return null;
    const cpId = actie === 'einde' ? postPauzeUitKlok(repo.listClockEvents(team.id), t)?.checkpointId ?? Number(checkpointId) : Number(checkpointId);
    const cp = postVan(hike, cpId);
    if (!cp) return null; // geen post: de service zelf weigert
    return bedienStand(hike, cp, naam, t).ok ? null : NIET_BIJ_POST;
  }

  /**
   * Fixronde 1 (Q4): { ok, afstandM, oud } voor leiding `naam` bij post `cp` — dezelfde regel als bedienFout. afstandM = afstand
   * van de laatste leidinglocatie (null zonder locatie), oud = geen locatie of ouder dan 2 min. ok is altijd true als de schakelaar uit staat.
   */
  function bedienStand(hike, cp, naam, t = now(), fixes = null) {
    const inst = instVan(cp);
    const fix = (fixes ?? repo.lastFixesByLeiding(hike.id)).find((f) => f.leidingName === naam);
    const afstandM = fix ? Math.round(haversineM(fix, cp)) : null;
    // Eindreview M-a: leeftijd vanaf ontvangst door de server (marge 15 s), zodat een telefoon met een achterlopende klok niet
    // altijd 'te oud' is. Een fix die de server echt lang geleden ontving blijft te oud.
    const sinds = fix ? Math.max(fix.ts, (fix.receivedAt ?? fix.ts) - 15_000) : null;
    const oud = !fix || t - sinds > BEDIEN_LOCATIE_MAX_MS;
    return { ok: !inst.alleenOpLocatie || (!oud && haversineM(fix, cp) <= inst.bedienAfstandM), afstandM, oud };
  }

  /**
   * Fixronde 1 (Q4): per team de post waar hij "Nu hier" is (zelfde regel als het postscherm), voor "Pauze aan" op de teamkaart.
   * → Map teamId → { checkpointId, postLabel, pauze, bedienen }.
   */
  function hierPerTeam(hike, naam, t = now()) {
    const uit = new Map();
    const posten = repo.listCheckpoints(hike.id).filter((c) => c.post);
    if (!posten.length) return uit;
    const teams = repo.actieveTeams(hike.id);
    const bez = repo.listPostBezoeken(hike.id);
    const hits = new Map(teams.map((tm) => [tm.id, repo.listHits(tm.id)]));
    const overrides = new Map(teams.map((tm) => [tm.id, repo.listOverrides(tm.id)]));
    const pauzeCp = new Map(teams.map((tm) => [tm.id, postPauzeUitKlok(repo.listClockEvents(tm.id), t)?.checkpointId ?? null]));
    const fixes = repo.lastFixesByLeiding(hike.id);
    for (const cp of posten) {
      const st = postStanden({ cp, teams, bezoeken: bez, hits, pauzeCp, overrides, t });
      for (const tm of teams) {
        if (st.get(tm.id).stand !== 'nu_hier' || uit.has(tm.id)) continue;
        uit.set(tm.id, { checkpointId: cp.id, postLabel: postLabel(cp), pauze: pauzeCp.get(tm.id) === cp.id, bedienen: bedienStand(hike, cp, naam, t, fixes) });
      }
    }
    return uit;
  }

  /** J12/J16: postscherm — post, stand en afstand per patrouille, logboek (nieuwste bovenaan). null = geen post. */
  function overzicht(hikeId, checkpointId, t = now(), naam = null) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike) return null;
    const cp = postVan(hike, checkpointId);
    if (!cp) return null;
    const teams = repo.actieveTeams(hike.id);
    const bez = repo.listPostBezoeken(hike.id);
    const hits = new Map(teams.map((tm) => [tm.id, repo.listHits(tm.id)]));
    const overrides = new Map(teams.map((tm) => [tm.id, repo.listOverrides(tm.id)]));
    const klok = new Map(teams.map((tm) => [tm.id, repo.listClockEvents(tm.id)]));
    const pauzeCp = new Map(teams.map((tm) => [tm.id, postPauzeUitKlok(klok.get(tm.id), t)?.checkpointId ?? null]));
    const standen = postStanden({ cp, teams, bezoeken: bez, hits, pauzeCp, overrides, t });
    const patrouilles = teams.map((tm) => {
      const f = repo.lastFix(tm.id);
      return { id: tm.id, name: tm.name, color: tm.color, ...standen.get(tm.id), pauze: pauzeCp.get(tm.id) === cp.id,
        klok: clockState(klok.get(tm.id), t).status, afstandM: f ? Math.round(haversineM(f, cp)) : null, fixAt: f?.ts ?? null };
    });
    // Eindreview I3: een QR-bezoek met een scan op afstand krijgt de afstand mee ("op afstand, ± N m" in het logboek).
    const verScans = repo.listScans(hike.id).filter((x) => x.soort === 'post' && x.melding === 'afstand');
    const logboek = bez.filter((b) => b.checkpointId === cp.id).reverse()
      .map(({ id, teamId, soort, reden, at, by }) => {
        const sc = reden === 'qr' && soort === 'aan' ? verScans.find((x) => x.teamId === teamId && Math.abs(x.at - at) <= 5000) : null;
        return { id, teamId, soort, reden, at, by, ...(sc ? { opAfstandM: sc.afstandM } : {}) };
      });
    return { post: { id: cp.id, seq: cp.seq, lat: cp.lat, lon: cp.lon, naam: postNaamVan(cp), label: postLabel(cp), instellingen: instVan(cp) },
      patrouilles, logboek, bedienen: bedienStand(hike, cp, naam, t), serverNow: t };
  }

  return { start, einde, sync, status, verwerkFixes, tick, bedienFout, overzicht, hierPerTeam };
}
