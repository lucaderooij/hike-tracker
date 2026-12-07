// Ronde 5 Taak 2 (I2, I3, I5, P3–P6): QR-scans bij start en finish. Geen routecontrole.
import { userFromRequest, checkActiveTeam, WACHT_MSG } from '../auth.js';
import { clockState, totalWithCorrections } from '../logic/clock.js';
import { haversineM } from '../geo/geo.js';
import { SOORTEN_SCAN, LAATSTE_FIX_MS, WISSEL_MS, controleerCode, scanUrl, beslisScan, qrInstellingen, voorstelMinuten } from '../logic/qr.js';
import { HttpError, ARCHIVED_MSG, nieuweQrSleutel } from './hikeService.js';
import { createTimingService } from './timingService.js';
import { postNaamVan } from './postPauze.js';

const fail = (status, message, extra) => { const e = new HttpError(status, message); e.extra = extra; throw e; };
const VERVANG_REDEN = 'QR-start vervangt GPS-start';
export const ONGELDIG_MSG = 'Deze code is niet geldig.';
const QR_UIT_MSG = 'Scannen met QR staat uit voor deze hike.';
const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const getal = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
// Eindreview M-b: een negatieve nauwkeurigheid is ongeldig (telt als 'geen').
const nauwk = (v) => { const n = getal(v); return n != null && n >= 0 ? n : null; };

const TEKST = {
  gestart: () => 'Gestart! De klok loopt.',
  gefinisht: () => 'Gefinisht! De klok is gestopt.',
  al_gestart: () => 'De klok liep al.',
  te_vroeg: (min) => `De finish telt pas na ${min} min.`,
  niet_gestart: () => 'De klok is nog niet gestart. Scan eerst de startcode.',
  al_gefinisht: () => 'Jullie zijn al gefinisht.',
  finish_via_leiding: () => 'Deze code finisht niet. De leiding finisht jullie.',
};

export function createScanService(deps) {
  const { repo, realtime, now = Date.now } = deps;
  deps.timingService ??= createTimingService(deps);
  const timing = deps.timingService;
  const hikeOf = (id) => repo.getHike(Number(id)) ?? fail(404, 'Niet gevonden');

  /** QR-instellingen met minuten ingevuld (null → voorstel uit de routelengte). */
  const qrVan = (hike) => {
    const qr = qrInstellingen(hike.settings);
    if (qr.minLooptijd.minuten == null) qr.minLooptijd = { ...qr.minLooptijd, minuten: voorstelMinuten(hike.routeLengthM) };
    return qr;
  };
  // Ronde 6 Taak 5 (Q3): scan van de vaste code van een post. Alleen de patrouille (teamcode-login van de scanpagina);
  // de eerste scan start de pauze als start.qr aan staat, een tweede scan beëindigt hem niet.
  function scanPost(req, body, hikeId) {
    const cpId = body.cp == null ? NaN : Number(body.cp);
    const hike = repo.getHike(hikeId);
    const nu = now();
    if (!hike || !Number.isInteger(cpId)
      || !controleerCode({ sleutel: repo.qrSleutel(hikeId), hikeId, soort: 'post', k: body.k, checkpointId: cpId, nu })) fail(403, ONGELDIG_MSG);
    if (hike.status === 'concept') fail(409, WACHT_MSG);
    if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
    if (hike.status !== 'active') fail(409, 'Deze hike is niet actief');
    const cp = repo.getCheckpoint(cpId);
    if (!cp || cp.hikeId !== hikeId || !cp.post) fail(403, ONGELDIG_MSG);
    const user = userFromRequest(req, deps.config.tokenSecret);
    if (!user || (user.role !== 'team' && user.role !== 'leiding')) fail(401, 'Niet ingelogd', { gpsControle: false });
    if (user.role !== 'team') fail(403, 'Deze code is voor patrouilles. Scan hem met de telefoon van de patrouille.');
    const r = checkActiveTeam(repo, user, deps.config.tokenSecret);
    if (r.error) fail(r.status, r.error);
    if (r.team.hikeId !== hikeId) fail(403, ONGELDIG_MSG);
    const team = r.team, naam = postNaamVan(cp);
    const al = deps.postPauze?.status(team.id, nu);
    let resultaat, at = nu, verWeg = false, afstandM = null;
    if (al?.checkpointId === cp.id) resultaat = 'post_al_pauze';
    else {
      const lat = getal(body.lat), lon = getal(body.lon), acc = nauwk(body.accuracy);
      const pos = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && acc != null ? { lat, lon, accuracy: acc } : null;
      const s = deps.postPauze?.start(team.id, cp.id, { reden: 'qr', pos }, 'qr');
      resultaat = s?.gepauzeerd ? 'post_pauze' : s?.klok === 'not_started' ? 'post_niet_gestart' : 'post_bezocht';
      if (pos) afstandM = Math.round(haversineM(pos, cp));
      if (s?.reden === 'ver_weg') { verWeg = true; afstandM = s.afstandM ?? afstandM; }
      if (s?.gepauzeerd) at = s.at;
    }
    // Eindreview I3: een post-scan duidelijk buiten de post telt als bezoek, maar leiding krijgt "scan op afstand" (zoals start/finish).
    const melding = verWeg ? 'afstand' : null;
    const tekst = { post_pauze: `Pauze bij ${naam}. De klok staat stil.`, post_al_pauze: `De klok staat al stil bij ${naam}.`,
      post_bezocht: verWeg ? `${naam} is geregistreerd. Jullie klok loopt door.` : `${naam} is gescand.`, post_niet_gestart: `${naam} is gescand. Jullie klok is nog niet gestart.` }[resultaat];
    const id = repo.insertScan({ hikeId, teamId: team.id, soort: 'post', resultaat, door: 'patrouille', lat: getal(body.lat),
      lon: getal(body.lon), accuracy: nauwk(body.accuracy), afstandM, melding, at: nu });
    repo.log(hikeId, 'qr', 'scan', { scanId: id, teamId: team.id, soort: 'post', checkpointId: cp.id, resultaat, melding }, nu);
    realtime?.emitScan?.(hikeId, { teamId: team.id, resultaat, melding, at: nu });
    return { resultaat, tekst, at, klok: clockState(repo.listClockEvents(team.id), now()), gpsControle: false };
  }

  const sleutelVan = (hike) => {
    let s = repo.qrSleutel(hike.id);
    if (!s) { s = nieuweQrSleutel(); repo.setQrSleutel(hike.id, s); }
    return s;
  };

  return {
    qrVan,

    /** POST /api/scan. `req` voor de login (401 vertelt of de GPS-controle aan staat). */
    scan(req, body = {}) {
      const hikeId = Number(body.h), soort = body.s;
      const t = body.t == null ? undefined : Number(body.t);
      const teamId = body.team == null ? undefined : Number(body.team);
      if (soort === 'post' && Number.isInteger(hikeId) && typeof body.k === 'string') return scanPost(req, body, hikeId);
      if (!Number.isInteger(hikeId) || !SOORTEN_SCAN.includes(soort) || typeof body.k !== 'string') fail(400, 'Ongeldige scan');
      const hike = repo.getHike(hikeId);
      const nu = now();
      // Vervalste of oude code: 403, er wordt niets geschreven.
      if (!hike || !controleerCode({ sleutel: repo.qrSleutel(hikeId), hikeId, soort, k: body.k, t, teamId, nu })) fail(403, ONGELDIG_MSG);
      if (hike.status === 'concept') fail(409, WACHT_MSG);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      if (hike.status !== 'active') fail(409, 'Deze hike is niet actief');
      const qr = qrVan(hike);
      if (!qr.aan) fail(409, QR_UIT_MSG);
      const gpsControle = qr.gpsControle.aan;
      const user = userFromRequest(req, deps.config.tokenSecret);
      if (!user || (user.role !== 'team' && user.role !== 'leiding')) fail(401, 'Niet ingelogd', { gpsControle });
      let team, by, door;
      if (user.role === 'team') {
        const r = checkActiveTeam(repo, user, deps.config.tokenSecret);
        if (r.error) fail(r.status, r.error);
        if (r.team.hikeId !== hikeId) fail(403, ONGELDIG_MSG);
        if (soort === 'team') fail(403, 'Alleen leiding kan deze code scannen.');
        team = r.team; by = 'qr'; door = 'patrouille';
      } else {
        if (soort !== 'team') fail(403, 'Deze code is voor patrouilles. Scan hem met de telefoon van de patrouille.');
        team = repo.getTeam(teamId);
        if (!team || team.hikeId !== hikeId) fail(404, 'Niet gevonden');
        if (team.disabledAt != null) fail(409, 'Deze patrouille doet niet mee.');
        by = user.name; door = `leiding:${user.name}`;
      }
      if (soort === 'wissel' && !qr.wisselCode.aan) fail(409, 'De wisselende finish-code staat uit.');
      if (soort === 'team' && !qr.leidingScant.aan) fail(409, 'Leiding scant de patrouille staat uit.');

      const events = repo.listClockEvents(team.id);
      const startEv = events.find((e) => e.type === 'start');
      // Eindreview M-1: looptijd plus alleen de vervang-correctie (geen straffen of handmatige correcties), zodat
      // minLooptijd na "scan wint" vanaf de scan telt.
      const kale = clockState(events, nu);
      const correcties = startEv ? repo.listCorrections(team.id).filter((c) => c.at >= startEv.at && c.reason === VERVANG_REDEN) : [];
      const klok = { ...kale, elapsedMs: totalWithCorrections(kale.elapsedMs, correcties) };
      const hits = repo.listHits(team.id).filter((h) => startEv && h.at >= startEv.at).length
        + repo.listOverrides(team.id).filter((o) => o.status === 'hit' && startEv && o.at >= startEv.at).length;
      // Locatie: van de scanpagina, anders de laatste fix van de patrouille van ≤ 2 min oud.
      let lat = getal(body.lat), lon = getal(body.lon), accuracy = nauwk(body.accuracy);
      if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        const f = repo.lastFix(team.id);
        const vers = f && nu - f.ts <= LAATSTE_FIX_MS;
        lat = vers ? f.lat : null; lon = vers ? f.lon : null; accuracy = vers ? f.accuracy ?? null : null;
      }
      const route = (hike.route ?? []).map(pt);
      const alVervangen = correcties.some((c) => c.reason === VERVANG_REDEN && c.at >= startEv.at);
      const beslis = (afstandM) => beslisScan({ qr, soort, klok, startBy: startEv?.by ?? null, startAt: startEv?.at ?? null,
        hitsSindsStart: hits, nu, afstandM, accuracyM: accuracy, alVervangen });
      const isStartActie = ['start', 'vervang_start'].includes(beslis(null).actie) || soort === 'start';
      const doel = isStartActie ? route[0] : route.at(-1);
      const afstandM = gpsControle && lat != null && doel ? haversineM({ lat, lon }, doel) : null;
      const b = beslis(afstandM);
      let { resultaat } = b, at = nu;
      if (b.actie === 'start' || b.actie === 'stop') {
        const r = b.actie === 'start' ? timing.startDoorScan(team, by) : timing.stopDoorScan(team, by);
        if (r.ok) at = r.at;
        else resultaat = b.actie === 'start' ? 'al_gestart' : clockState(repo.listClockEvents(team.id), nu).status === 'finished' ? 'al_gefinisht' : 'niet_gestart';
      } else if (b.actie === 'vervang_start') {
        // P5: de starttijd wordt de scantijd, via een correctie die leiding ziet.
        // Eindreview M-1: -kale looptijd (zonder correcties), niet de wandkloktijd (die telt pauzes mee). Straffen blijven staan.
        const deltaMs = -kale.elapsedMs;
        if (deltaMs < 0) timing.addCorrection(team.id, { deltaSeconds: deltaMs / 1000, reason: VERVANG_REDEN }, by);
      }
      const melding = resultaat === b.resultaat ? b.melding : null;
      const id = repo.insertScan({ hikeId, teamId: team.id, soort, resultaat, door, lat, lon, accuracy,
        afstandM: afstandM == null ? null : Math.round(afstandM), melding, at: nu });
      repo.log(hikeId, by, 'scan', { scanId: id, teamId: team.id, soort, resultaat, melding }, nu);
      // Eindreview M-2: hoogstens één open te_vroeg-melding per patrouille. Een herhaling wordt direct als gezien opgeslagen
      // en geeft geen nieuwe melding (geen toast of piep).
      const herhaling = melding === 'te_vroeg' && repo.listScans(hikeId)
        .some((x) => x.id !== id && x.teamId === team.id && x.melding === 'te_vroeg' && x.gezienOp == null);
      if (herhaling) repo.setScanGezien(id, nu, 'herhaling');
      realtime?.emitScan?.(hikeId, { teamId: team.id, resultaat, melding: herhaling ? null : melding, at: nu });
      return { resultaat, tekst: TEKST[resultaat](qr.minLooptijd.minuten), at, klok: clockState(repo.listClockEvents(team.id), now()), gpsControle };
    },

    /** GET /api/hikes/:id/qr/:soort.svg — URL van een afgedrukte code. */
    codeUrl(origin, id, soort) {
      if (!['start', 'finish', 'startfinish'].includes(soort)) fail(404, 'Niet gevonden');
      const hike = hikeOf(id);
      return scanUrl(origin, { hikeId: hike.id, soort, sleutel: sleutelVan(hike) });
    },

    /** Ronde 6 Taak 3 (Q3): GET /api/hikes/:id/qr/post/:cpId.svg — vaste code van een post van deze hike. */
    postCodeUrl(origin, id, cpId) {
      const hike = hikeOf(id);
      const cp = repo.getCheckpoint(Number(cpId));
      if (!cp || cp.hikeId !== hike.id || !cp.post) fail(404, 'Niet gevonden');
      return scanUrl(origin, { hikeId: hike.id, soort: 'post', sleutel: sleutelVan(hike), checkpointId: cp.id });
    },

    nieuweSleutel(id, by) {
      const hike = hikeOf(id);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      repo.transaction(() => {
        repo.setQrSleutel(hike.id, nieuweQrSleutel());
        repo.log(hike.id, by, 'qr.nieuw', null, now());
      });
    },

    wisselUrl(origin, id) {
      const hike = hikeOf(id);
      if (!qrVan(hike).wisselCode.aan) fail(409, 'De wisselende finish-code staat uit.');
      const t = Math.floor(now() / WISSEL_MS);
      return { url: scanUrl(origin, { hikeId: hike.id, soort: 'wissel', sleutel: sleutelVan(hike), t }), geldigTot: (t + 1) * WISSEL_MS };
    },

    /** Team-link voor "Mijn finish-code" (alleen met leidingScant aan en een lopende klok). */
    mijnCodeUrl(origin, team, hike) {
      const qr = qrVan(hike);
      if (!qr.aan || !qr.leidingScant.aan) fail(409, 'Leiding scant de patrouille staat uit.');
      const st = clockState(repo.listClockEvents(team.id), now()).status;
      if (st !== 'running' && st !== 'paused') fail(409, 'De klok loopt niet.');
      return scanUrl(origin, { hikeId: hike.id, soort: 'team', sleutel: sleutelVan(hike), teamId: team.id });
    },

    list: (id) => repo.listScans(hikeOf(id).id),

    gezien(id, by) {
      const s = repo.getScan(Number(id)) ?? fail(404, 'Niet gevonden');
      repo.setScanGezien(s.id, now(), by);
    },
  };
}
