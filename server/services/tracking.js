// Locaties verwerken (spec §6, §6b): opslaan, afstrepen, automatisch starten/finishen, realtime pushen.
import { haversineM } from '../geo/geo.js';
import { detectHits } from '../logic/progress.js';
import { teamVoortgang, controleerVerplicht } from './postVerplicht.js';
import { clockState, stoppedByLeiding } from '../logic/clock.js';
import { techniqueCompletions } from '../logic/technique.js';
import { walkedDistanceM, teamWindow } from '../logic/distance.js';
import { matchTrack, PARAMS } from '../geo/mapmatch.js';
import { DEFAULT_SETTINGS } from '../db/repo.js';
import { routeIndex, distToRouteM, matchDetail } from '../geo/route.js';
import { extraStraal, matchTolVoor } from '../logic/adaptief.js';
import { effectieveInstellingen } from '../config.js';
import { postPauzeUitKlok } from './postPauze.js';
import { RISICO_EXTRA_M as EXTRA_HOOG_M } from '../logic/risico.js'; // eigen naam: de simulatievariant 'risico' importeert RISICO_EXTRA_M ook

export const MAX_FIXES = 500;
const FUTURE_SLACK_MS = 60_000;
const NO_CP_FINISH_MS = 10 * 60_000;
const MAX_AGE_MS = 24 * 3_600_000;
const ANCHOR_MARGIN_M = 30;
const MAX_JUMP_SLACK_M = 40;
const LATE_START_M = 100;
const DISTANCE_EVERY_MS = 25_000; // < 30 s, zodat bij uploads van ~3 s de push binnen 30 s komt

const pt = (p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Valideert ruwe fixes; ongeldige (ook ouder dan 24 u) vallen weg, ts wordt begrensd op now+60 s. */
export function cleanFixes(raw, nowMs) {
  const out = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    if (!f || typeof f !== 'object') continue;
    const { lat, lon, accuracy, ts } = f;
    if (!finite(lat) || lat < -90 || lat > 90 || !finite(lon) || lon < -180 || lon > 180) continue;
    if (!finite(accuracy) || accuracy < 0 || !finite(ts) || ts < nowMs - MAX_AGE_MS) continue;
    out.push({ lat, lon, accuracy, ts: Math.min(ts, nowMs + FUTURE_SLACK_MS) });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Tijdstip van de laatste 'resume' die een stop herriep (klok was finished), anders null. */
function resumeAfterStopAt(events) {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  let at = null;
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.type === 'resume' && clockState(sorted.slice(0, i), e.at).status === 'finished') at = e.at;
  }
  return at;
}

// Ronde 4 Taak 2 (H2, H12): telefoonvlaggen van de telefoon zelf; alleen de laatste stand met een vlag, in het geheugen.
export const TELEFOON_GELDIG_MS = 5 * 60000;
const TELEFOON_VLAGGEN = ['batterijLaag', 'energieModus', 'gpsTraag'];
/** Alleen de drie bekende vlaggen, alleen echte true telt; geen object → null (veld genegeerd). */
export function schoonTelefoon(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return Object.fromEntries(TELEFOON_VLAGGEN.map((k) => [k, raw[k] === true]));
}

export function createTracking({ repo, realtime, now = Date.now, walkGraph = null, postPauze = null }) {
  // sleutel 'team:<id>' of 'leiding:<naam>' -> { vlaggen, at }; een stand zonder vlag laat de vorige aflopen.
  const telefoonStanden = new Map();
  function zetTelefoon(key, raw, t) {
    const v = schoonTelefoon(raw);
    if (v && TELEFOON_VLAGGEN.some((k) => v[k])) telefoonStanden.set(key, { vlaggen: v, at: t });
  }
  /** Geldige stand voor leiding (met resterendMs tot hij vervalt), of null. */
  function telefoonVan(kind, id, t = now()) {
    const key = `${kind}:${id}`;
    const s = telefoonStanden.get(key);
    if (!s) return null;
    const resterendMs = s.at + TELEFOON_GELDIG_MS - t;
    if (resterendMs <= 0) { telefoonStanden.delete(key); return null; }
    return { ...s.vlaggen, resterendMs };
  }
  const storedOutsideFinish = (teamId, s, since, finish) => !finish || repo.listFixes({ hikeId: repo.getTeam(teamId).hikeId, teamId, since })
    .some((f) => f.accuracy <= s.maxAccuracyM && haversineM(f, finish) > s.radiusM);
  // R17: routeindex + checkpoints met effectieve straal (rotonde: radiusM + afstand tot route), per hike gecachet.
  const hikeCache = new Map();
  // Ronde 5 Taak 5 (P8): klasse "hoog" + risicoStraal aan → (hitRadiusM ?? radiusM) + RISICO_EXTRA_M; los van gpsAdaptief.
  const prepared = (hike, cps, radiusM) => {
    const risicoAan = hike.settings?.risicoStraal !== false;
    const key = JSON.stringify([hike.routeLengthM, (hike.route ?? []).length, radiusM, risicoAan,
      cps.map((c) => [c.id, c.seq, c.lat, c.lon, c.source, c.routeDistanceM, c.risico])]);
    const hit = hikeCache.get(hike.id);
    if (hit?.key === key) return hit;
    const index = routeIndex(hike.route);
    const eff = cps.map((c) => (c.source === 'roundabout' && index.pts.length
      ? { ...c, hitRadiusM: radiusM + distToRouteM(index, c) } : c))
      .map((c) => (risicoAan && c.risico === 'hoog' ? { ...c, hitRadiusM: (c.hitRadiusM ?? radiusM) + EXTRA_HOOG_M } : c));
    const v = { key, index, cps: eff };
    hikeCache.set(hike.id, v);
    return v;
  };
  // R17: gematchte routevoortgang P per team (geheugen; bij herstart/afwijking opnieuw vanaf het anker).
  const progressCache = new Map();

  // Meldreferentie lastHitAt: laatste automatische hit of handmatige 'hit'-override, wat het laatst was.
  // Ronde 5 Taak 8: bronnen (label "na controle") alleen naar leiding (progress/live/results); patrouilles krijgen dit niet.
  // Ronde 6 Taak 8: met verplichte posten ('wacht_op_post', wachtOpPost) — zie services/postVerplicht.js.
  function progressOf(team, cps) {
    return teamVoortgang(repo, team, cps);
  }

  // Uitbreiding Taak 12: afgeronde routetechnieken (alleen als de hike-instelling aan staat).
  function techniquesOf(team, hike, cps) {
    if (!hike?.settings?.techniqueMarkers) return [];
    const bySeq = new Map(cps.map((c) => [c.seq, c]));
    return techniqueCompletions({ hits: repo.listHits(team.id), overrides: repo.listOverrides(team.id), checkpoints: cps })
      .map(({ seq, label, at }) => ({ seq, label, lat: bySeq.get(seq).lat, lon: bySeq.get(seq).lon, at }));
  }
  // Per team de al bekende markeringen (geheugen), zodat het event alleen bij nieuw behalen gaat.
  const knownTech = new Map();
  /** Vóór een wijziging aanroepen: legt de bestaande markeringen vast (eenmalig per team per proces). */
  function seedTechniques(team, hike, cps) {
    if (!knownTech.has(team.id)) knownTech.set(team.id, new Set(techniquesOf(team, hike, cps).map((t) => t.seq)));
  }
  /** Ná een wijziging aan hits/overrides: nieuwe markeringen naar team:<id>. */
  function emitNewTechniques(team, hike, cps) {
    const known = knownTech.get(team.id) ?? new Set();
    knownTech.set(team.id, known);
    for (const t of techniquesOf(team, hike, cps)) {
      if (known.has(t.seq)) continue;
      known.add(t.seq);
      realtime?.emitTechnique?.(team.id, t);
    }
  }

  // Uitbreiding Taak 14/16: gelopen afstand binnen het klokvenster (herberekend uit de opgeslagen fixes). Met het wegennet
  // van de hike (walkGraph, hike_graph) over de weg gematcht ('weg'); zonder wegennet of als matchen mislukt de gefilterde
  // GPS-afstand van Taak 14 ('gps'). Zelfde fixselectie (teamWindow). Uitkomst per team gecachet zolang fixes, klok en
  // wegennet gelijk blijven (/live en /results rekenen dan niet opnieuw).
  const matchCache = new Map(); // teamId -> { key, win, graph, at, value }
  /**
   * Volledige matching van een team (pad, bruggen, afstand, stats) of null zonder wegennet / bruikbare punten, plus de
   * afstandsuitkomst. Gecachet per team op (fixes, venster, graaf). `maxAgeMs` (alleen /live): is bij een gematcht spoor enkel het aantal fixes
   * veranderd en de uitkomst jonger dan dit, dan de vorige uitkomst (de push rekent elke 25 s exact).
   */
  function matchedOf(team, hike, t, { maxAgeMs = 0 } = {}) {
    const events = repo.listClockEvents(team.id);
    // Ronde 2 Taak 15: afstandOverWeg uit → geen map-matching (alleen GPS-afstand, ook geen spoor over de weg in het archief).
    const overWeg = hike.settings?.afstandOverWeg !== false;
    const graph = overWeg ? (walkGraph?.get(hike.id) ?? null) : null;
    if (!graph && overWeg) walkGraph?.ensure(hike.id)?.catch?.(() => {}); // ophalen op de achtergrond; fouten → terugval
    // Ronde 2 Taak 16 (100+ patrouilles): /live (maxAgeMs) neemt een uitkomst jonger dan maxAgeMs over, ook bij GPS-afstand en
    // zonder de fixes te lezen, zolang klok, nauwkeurigheidsgrens en wegennet gelijk zijn. De 'distance'-push (elke 25 s,
    // zonder maxAgeMs) rekent exact. Zie DECISIONS.md.
    const ck = JSON.stringify([events.length, events.at(-1)?.type, events.at(-1)?.at, hike.settings?.maxAccuracyM]);
    const vorige = matchCache.get(team.id);
    if (maxAgeMs && vorige && vorige.graph === graph && vorige.ck === ck && t - vorige.at < maxAgeMs) return vorige.value;
    // Niets veranderd aan fixes en klok (bv. gefinishte patrouille): uitkomst blijft gelijk, zonder alle fixes te lezen.
    const fk = repo.fixSleutel?.(team.id);
    if (vorige && fk != null && vorige.fk === fk && vorige.graph === graph && vorige.ck === ck) return vorige.value;
    const fixes = repo.listFixes({ hikeId: hike.id, teamId: team.id });
    const opts = teamWindow(fixes, events, hike.settings, t);
    const win = `${opts.fromTs}:${opts.toTs}:${opts.maxAccuracyM}`;
    const key = `${fixes.length}:${fixes.at(-1)?.ts}:${win}`;
    const hit = matchCache.get(team.id);
    if (hit && hit.graph === graph && hit.win === win && (hit.key === key || (hit.value.match && t - hit.at < maxAgeMs))) {
      hit.ck = ck; hit.fk = fk; return hit.value;
    }
    let match = null;
    if (graph) {
      try {
        const m = matchTrack(graph, fixes, opts);
        // Plausibel? Te veel punten buiten het wegennet of een veel langere route dan GPS → terugval op GPS (Eindreview).
        if (m?.stats.points && m.stats.noCandidate / m.stats.points <= PARAMS.MAX_NO_CAND_FRAC
          && m.distanceM <= PARAMS.MAX_MATCH_RATIO * walkedDistanceM(fixes, opts)) match = m;
      } catch (e) { console.warn(`Map-matching team ${team.id} mislukt: ${e.message}`); }
    }
    const value = { match, distance: match ? { distanceM: match.distanceM, distanceSource: 'weg' }
      : { distanceM: walkedDistanceM(fixes, opts), distanceSource: 'gps' } };
    matchCache.set(team.id, { key, win, graph, ck, fk, at: t, value });
    return value;
  }
  const distanceInfo = (team, hike, t, o) => matchedOf(team, hike, t, o).distance;
  const distanceOf = (team, hike, t) => distanceInfo(team, hike, t).distanceM;
  const distanceSentAt = new Map(); // teamId -> laatste 'distance'-push (geheugen)

  function ingestLeiding(user, fixes, t, telefoon) {
    const hike = repo.getActiveHike();
    if (!hike) return { error: 'Er is geen actieve hike', status: 403 };
    zetTelefoon(`leiding:${user.name}`, telefoon, t);
    if (fixes.length) {
      repo.insertFixes(fixes.map((f) => ({ ...f, hikeId: hike.id, leidingName: user.name, receivedAt: t })));
      const l = fixes.at(-1);
      realtime?.emitLocation(hike.id, { kind: 'leiding', id: user.name, name: user.name, color: null,
        lat: l.lat, lon: l.lon, accuracy: l.accuracy, ts: l.ts, phone: repo.contactForLeiding(user.name)?.phone ?? null,
        telefoon: telefoonVan('leiding', user.name, t) });
    }
    return { accepted: fixes.length };
  }

  function ingestTeam(user, fixes, t, telefoon) {
    const team = repo.getTeam(user.teamId);
    const hike = team && repo.getHike(team.hikeId);
    if (!hike || hike.status !== 'active') return { error: 'Deze hike is niet actief', status: 403 };
    zetTelefoon(`team:${team.id}`, telefoon, t);
    const s = effectieveInstellingen(hike.settings); // Ronde 4 Taak 12: gpsAdaptief alleen met HT_GPS_ADAPTIEF=1
    const cps = repo.listCheckpoints(hike.id);
    const route = (hike.route ?? []).map(pt);
    const start = route[0], finish = route.at(-1);
    const half = 0.5 * (hike.routeLengthM ?? 0);
    const prep = prepared(hike, cps, s.radiusM);
    seedTechniques(team, hike, cps);

    let hitsChanged = false, clockChanged = false, accepted = [];
    repo.transaction(() => {
      let prev = repo.lastFix(team.id);
      accepted = prev ? fixes.filter((f) => f.ts > prev.ts) : fixes;
      if (!accepted.length) return;
      const events = repo.listClockEvents(team.id);
      const cpBySeq = new Map(cps.map((c) => [c.seq, c]));
      const isGood = (f) => f.accuracy <= s.maxAccuracyM;
      const inFinish = (f) => finish && haversineM(f, finish) <= s.radiusM;
      // Laatste nauwkeurige opgeslagen fix (vóór deze batch): start/finish kijken alleen naar nauwkeurige fixes.
      let prevGood = prev ? repo.lastGoodFix(team.id, s.maxAccuracyM) : null;
      // Na Hervat-na-Stop pas weer auto-finish na een nauwkeurige fix buiten de finishcirkel.
      const resumeAt = resumeAfterStopAt(events);
      let finishArmed = resumeAt == null || storedOutsideFinish(team.id, s, resumeAt, finish);
      // Anker: laatst gehaalde checkpoint, ook via een handmatige 'hit'-override (leiding herstelt een team).
      let lastHit = -1, lastHitAt = null;
      for (const h of repo.listHits(team.id)) if (h.checkpointSeq > lastHit) { lastHit = h.checkpointSeq; lastHitAt = h.at; }
      for (const o of repo.listOverrides(team.id)) {
        if (o.status === 'hit' && o.checkpointSeq > lastHit) { lastHit = o.checkpointSeq; lastHitAt = o.at; }
      }
      const anchorM = () => cpBySeq.get(lastHit)?.routeDistanceM ?? 0;
      // R17: routevoortgang P (geheugen, geldig zolang de laatste opgeslagen fix dezelfde is).
      const cached = progressCache.get(team.id);
      // Nooit op het anker zelf: een hit valt binnen de straal, dus vóór het checkpoint (marge 30 m).
      const fresh = cached && prev && cached.ts === prev.ts;
      let P = Math.max(fresh ? cached.P : 0, anchorM() - ANCHOR_MARGIN_M);
      let lastMatchTs = fresh ? cached.mts : null;
      const firstGoodTs = repo.firstGoodFix(team.id, s.maxAccuracyM)?.ts ?? null;
      repo.insertFixes(accepted.map((f) => ({ ...f, hikeId: hike.id, teamId: team.id, receivedAt: t })));
      const set = (k) => s[k] ?? DEFAULT_SETTINGS[k];
      let firstGood = firstGoodTs;
      const startR = set('startRadiusM');
      // Ronde 4 Taak 1 (H1, M1): alle fixes van het team (incl. deze batch), één keer per batch en alleen als nodig.
      let teamFixes = null;
      const alleFixes = () => (teamFixes ??= repo.listFixes({ hikeId: hike.id, teamId: team.id }));
      const inStart = (f) => isGood(f) && haversineM(f, start) <= startR;
      // Laatste nauwkeurige fix binnen de startcirkel, ook uit eerdere batches (start over twee verzendingen).
      let lastIn = start && clockState(events, accepted[0].ts).status === 'not_started'
        ? alleFixes().filter((f) => f.ts < accepted[0].ts && inStart(f)).at(-1) ?? null : null;
      // "Zeker buiten": verder dan startR + mS, met mS = min(startR, max(0, accuracy − 10)); zonder accuracy mS = 0.
      const zekerBuiten = (f) => haversineM(f, start) > startR + Math.min(startR, Math.max(0, (f.accuracy ?? 10) - 10));
      const record = (type, at, extra = {}) => {
        const ev = { teamId: team.id, type, at, by: 'auto' };
        repo.insertClockEvent(ev); events.push(ev); clockChanged = true;
        repo.log(hike.id, 'auto', `clock.${type}`, { teamId: team.id, type, at, ...extra }, t);
      };
      for (const curr of accepted) {
        // Ronde 3 Taak 9 (L9): na een stop door leiding telt er niets meer (geen afstrepen, geen automatische start of
        // finish); de fix is wel opgeslagen, zodat leiding ziet waar de patrouille loopt. Hervat zet dit terug.
        if (stoppedByLeiding(events, curr.ts)) {
          prev = curr;
          if (isGood(curr)) prevGood = curr;
          continue;
        }
        // Afstrepen ook vóór klokstart (patrouille kan het startpunt missen) — zie DECISIONS.
        if (firstGood == null && isGood(curr)) firstGood = curr.ts;
        const refAt = clockState(events, curr.ts).startedAt ?? firstGood;
        // Allereerste nauwkeurige fix van het team zonder anker: P initialiseren zonder sprongbegrenzing
        // (telefoon pas onderweg aangezet).
        const initial = lastMatchTs == null && lastHit < 0 && firstGoodTs == null && P === 0
          && (!start || haversineM(curr, start) > LATE_START_M);
        lastMatchTs ??= refAt;
        // Matchen alleen met fixes ≤ 2×matchToleranceM nauwkeurig; sprong vooruit begrensd op maxSpeedMps.
        // Na ronde 3 (gpsAdaptief aan): toelating en maxDistM = clamp(a + tol, 2·tol, 3·tol) — zie adaptief.js.
        const tol = matchTolVoor(curr.accuracy, { matchToleranceM: set('matchToleranceM'), gpsAdaptief: s.gpsAdaptief });
        const md = isGood(curr) && curr.accuracy <= tol
          ? matchDetail(prep.index, curr, P, { maxDistM: tol, backM: 20,
            maxAheadM: initial ? Infinity : set('maxSpeedMps') * Math.max(0, curr.ts - (lastMatchTs ?? curr.ts)) / 1000 + MAX_JUMP_SLACK_M })
          : { d: null, ahead: false };
        const matched = md.d;
        // Fix ligt op de route maar onwaarschijnlijk ver vooruit: GPS-uitschieter, telt niet voor afstrepen.
        const outlier = md.ahead;
        if (start && inStart(curr)) lastIn = curr;
        // Verlaat deze fix de startcirkel ("zeker buiten")? Dan regelt de gewone (geïnterpoleerde) start het, niet de terugval.
        const leaving = !!(start && lastIn && isGood(curr) && zekerBuiten(curr));
        // Gematcht: vensterregel (geen tijdpoort). Niet gematcht: R15-tijdpoort als terugval.
        const dh = { prev, curr, checkpoints: prep.cps, lastHit, radiusM: s.radiusM,
          lookahead: s.lookahead, maxAccuracyM: s.maxAccuracyM,
          progressPrev: P, progressCurr: matched, progressWindowM: set('progressWindowM'),
          // Vooruitkijkvenster schuift mee met de gematchte voortgang (laat aangezette telefoon, grote afsnijding).
          lookaheadBase: prep.cps.reduce((b, c) => (c.routeDistanceM != null
            && c.routeDistanceM < Math.min(P, matched ?? P) - set('progressWindowM') ? Math.max(b, c.seq) : b), lastHit),
          lastHitDistanceM: anchorM(), lastHitAt, refAt,
          maxSpeedMps: set('maxSpeedMps'), progressSlackM: set('progressSlackM'),
          straalExtra: s.gpsAdaptief === true ? (a) => extraStraal(a, s) : null };
        for (const seq of outlier ? [] : detectHits(dh)) {
          repo.insertHit({ teamId: team.id, checkpointSeq: seq, at: curr.ts });
          lastHit = seq; lastHitAt = curr.ts; hitsChanged = true;
          // Terugval-start: eerste automatische hit terwijl de klok nog niet loopt (startcirkel nooit geraakt,
          // telefoon pas onderweg aan). Start op de laatste nauwkeurige fix binnen 2×startRadiusM vóór de hit, anders op de hit.
          // Alleen voor een checkpoint buiten de startcirkel; daarbinnen geldt de gewone regel (cirkel verlaten).
          const hitCp = cpBySeq.get(seq);
          if (start && hitCp && !leaving && haversineM(hitCp, start) > startR && clockState(events, curr.ts).status === 'not_started') {
            // Ronde 4 Taak 1: niet als de patrouille in de 120 s vóór de hit nog binnen de startcirkel stond (uitschieter).
            const opStart = alleFixes().some((f) => f.ts <= curr.ts && f.ts >= curr.ts - 120_000 && inStart(f));
            const near = alleFixes()
              .filter((f) => f.ts <= curr.ts && isGood(f) && haversineM(f, start) <= 2 * startR).at(-1);
            if (!opStart) record('start', near?.ts ?? curr.ts, { fallback: true });
          }
        }
        if (matched != null) { P = Math.max(P, matched); lastMatchTs = curr.ts; }
        const status = clockState(events, curr.ts).status;
        const good = isGood(curr);
        if (good && !inFinish(curr)) finishArmed = true;
        if (status === 'not_started' && start && lastIn && good && zekerBuiten(curr)) {
          // Start = geïnterpoleerd moment van het passeren van de cirkelrand op lastIn→curr (ook bij een fixgat of
          // onzekere fixes ertussen); lastIn = laatste nauwkeurige fix binnen de cirkel.
          const d0 = haversineM(lastIn, start), d1 = haversineM(curr, start);
          const frac = Math.min(1, Math.max(0, (startR - d0) / (d1 - d0)));
          record('start', Math.round(lastIn.ts + (curr.ts - lastIn.ts) * frac));
        // Uitspraak R7 deel 3: ook finishen tijdens een open POSTpauze (by 'post:<id>'); de stop sluit de pauze, sync zet het
        // bezoek op af 'klok'. Een handmatige pauze van leiding finisht niet automatisch.
        } else if ((status === 'running' || (status === 'paused' && postPauzeUitKlok(events, curr.ts)))
          && finishArmed && good && inFinish(curr)) {
          const lastCp = cpBySeq.get(lastHit);
          const enough = cps.length
            ? lastCp != null && (lastCp.routeDistanceM ?? 0) >= half
            : clockState(events, curr.ts).elapsedMs >= NO_CP_FINISH_MS;
          if (enough) record('stop', curr.ts);
        }
        prev = curr;
        if (good) prevGood = curr;
      }
      progressCache.set(team.id, { P, ts: accepted.at(-1).ts, mts: lastMatchTs });
    });

    const clock = clockState(repo.listClockEvents(team.id), t);
    if (accepted.length) {
      const l = accepted.at(-1);
      realtime?.emitLocation(hike.id, { kind: 'team', id: team.id, name: team.name, color: team.color,
        lat: l.lat, lon: l.lon, accuracy: l.accuracy, ts: l.ts, telefoon: telefoonVan('team', team.id, t) });
    }
    if (hitsChanged) {
      realtime?.emitProgress(hike.id, { teamId: team.id, ...progressOf(team, cps) });
      emitNewTechniques(team, hike, cps);
    }
    if (clockChanged) { realtime?.emitClock(hike.id, team.id, clock); postPauze?.sync(team.id, t); }
    // Ronde 6 Taak 5: aanwezigheid per post met de ruwe opgeslagen fixes (zoals postAanwezig.js vraagt; het filter dempt sprongen en
    // neemt de nauwkeurigheidsgrens zelf mee); ná een finish in deze batch.
    if (accepted.length && postPauze) {
      try { postPauze.verwerkFixes(team, hike, accepted); }
      catch (e) { console.error('postPauze', e); }
    }
    // Ronde 6 Taak 8: verplichte post pas ná het verwerken van de postbezoeken uit deze batch (late wachtrij: geen onterechte melding).
    if (hitsChanged) controleerVerplicht({ repo, realtime, teamId: team.id, t });
    // Alleen naar de hike-room (leiding), gedrosseld: hoogstens eens per 25 s per team.
    if (accepted.length && t - (distanceSentAt.get(team.id) ?? -Infinity) >= DISTANCE_EVERY_MS) {
      distanceSentAt.set(team.id, t);
      realtime?.emitDistance?.(hike.id, { teamId: team.id, ...distanceInfo(team, hike, t) });
    }
    // Een postpauze kan de klok in verwerkFixes nog veranderd hebben.
    return { accepted: accepted.length, clock: postPauze ? clockState(repo.listClockEvents(team.id), t) : clock };
  }

  return {
    progressOf,
    distanceOf,
    distanceInfo,
    matchedOf,
    techniquesOf,
    seedTechniques,
    emitNewTechniques,
    telefoonVan,
    ingest(user, rawFixes, telefoon) {
      const t = now();
      const fixes = cleanFixes(rawFixes, t);
      return user.role === 'team' ? ingestTeam(user, fixes, t, telefoon) : ingestLeiding(user, fixes, t, telefoon);
    },
  };
}
