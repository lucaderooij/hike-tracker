// Ronde 4 Taak 4 (H5, M3–M6): nauwkeurigheidskaart verwerken (na afronden), inhalen (bij opstarten) en opvragen.
// Alleen afgeronde hikes, alleen patrouillefixes binnen het klokvenster. Elke hike precies één keer (nk_hike): de bijdragen
// worden eerst per patrouille berekend (buiten de transactie), daarna in één korte transactie opgeteld, die opnieuw
// controleert of de hike al verwerkt is en nog bestaat.
import { clockState } from '../logic/clock.js';
import { walkedDistanceM } from '../logic/distance.js';
import { matchTrack, PARAMS } from '../geo/mapmatch.js';
import { CEL_M, bijdragenVanTeam, voegSamen, zichtbaar, celVoorApi } from '../logic/nauwkeurigheidKaart.js';

/**
 * Klokvenster van een patrouille in een afgeronde hike. Zelfde terugval als teamWindow (distance.js): is de klok nooit
 * gestart, of valt geen enkele fix binnen het venster (klok pas achteraf gezet, zoals in hike 2), dan alle fixes tot het
 * afronden van de hike. Zie DECISIONS (ronde 4 taak 4).
 */
export function klokVenster(events, fixes, eind) {
  const klok = clockState(events, eind);
  const tot = Math.min(klok.finishedAt ?? eind, eind);
  if (klok.startedAt != null && fixes.some((f) => f.ts >= klok.startedAt && f.ts <= tot)) return { van: klok.startedAt, tot };
  return { van: -Infinity, tot: eind };
}

const volgendeTik = () => new Promise((r) => setImmediate(r));

export function createNauwkeurigheidKaart({ repo, now = Date.now }) {
  const bezig = new Map(); // hikeId → promise (planVerwerking)
  let langsteTeamMs = 0; // meting: langste blokkade door één patrouille

  /** Gematcht pad van een team, of null (geen wegennet, of match niet plausibel: zelfde regel als tracking.matchedOf). */
  function padVan(graph, fixes, opts) {
    if (!graph) return null;
    try {
      const m = matchTrack(graph, fixes, opts);
      if (m?.stats.points && m.path.length >= 2 && m.stats.noCandidate / m.stats.points <= PARAMS.MAX_NO_CAND_FRAC
        && m.distanceM <= PARAMS.MAX_MATCH_RATIO * walkedDistanceM(fixes, opts)) return m.path;
    } catch (e) { console.warn(`Nauwkeurigheidskaart: map-matching mislukt (${e.message})`); }
    return null;
  }

  /** Voorbereiding: null als de hike niet afgerond is of al verwerkt. */
  function begin(hikeId) {
    const hike = repo.getHike(Number(hikeId));
    if (!hike || hike.status !== 'finished' || repo.nkIsVerwerkt(hike.id)) return null;
    const row = repo.getHikeGraph(hike.id);
    return { hike, graph: row ? JSON.parse(row.json) : null, eind: hike.finishedAt ?? now(), teams: repo.listTeams(hike.id) };
  }

  function bijdrageVan(job, team) {
    const t0 = performance.now();
    const fixes = repo.listFixes({ hikeId: job.hike.id, teamId: team.id });
    let b = null;
    if (fixes.length) {
      const venster = klokVenster(repo.listClockEvents(team.id), fixes, job.eind);
      const pad = padVan(job.graph, fixes, { maxAccuracyM: job.hike.settings?.maxAccuracyM, fromTs: venster.van, toTs: venster.tot });
      b = bijdragenVanTeam(fixes, pad, venster);
    }
    langsteTeamMs = Math.max(langsteTeamMs, performance.now() - t0);
    return b;
  }

  /** Eén korte transactie; opnieuw controleren (dubbel verwerken, of hike intussen verwijderd/hergebruikt id). */
  function vastleggen(hikeId, bijdragen) {
    return repo.transaction(() => {
      const hike = repo.getHike(hikeId);
      if (!hike || hike.status !== 'finished' || repo.nkIsVerwerkt(hikeId)) return false;
      const cellen = new Map();
      for (const b of bijdragen) {
        for (const sleutel of b.keys()) if (!cellen.has(sleutel)) {
          const c = repo.nkCel(sleutel);
          if (c) cellen.set(sleutel, c);
        }
        voegSamen(cellen, b);
      }
      for (const c of cellen.values()) repo.nkZetCel(c);
      repo.nkMarkeerVerwerkt(hikeId, now());
      return true;
    });
  }

  /** Synchroon (inhalen bij opstarten, vóór listen). False als niet afgerond of al verwerkt. */
  function verwerkHike(hikeId) {
    const job = begin(hikeId);
    if (!job) return false;
    return vastleggen(job.hike.id, job.teams.map((t) => bijdrageVan(job, t)).filter(Boolean));
  }

  /** Asynchroon: na elke patrouille terug naar de event-loop; nooit yielden binnen de transactie. */
  async function verwerkHikeAsync(hikeId) {
    await volgendeTik();
    const job = begin(hikeId);
    if (!job) return false;
    const bijdragen = [];
    for (const team of job.teams) {
      const b = bijdrageVan(job, team);
      if (b) bijdragen.push(b);
      await volgendeTik();
    }
    return vastleggen(job.hike.id, bijdragen);
  }

  /** Na afronden: start op de achtergrond (na het antwoord); fouten alleen loggen, inhalen probeert het later opnieuw. */
  function planVerwerking(hikeId) {
    const id = Number(hikeId);
    const vorige = bezig.get(id) ?? Promise.resolve();
    const p = vorige.then(() => verwerkHikeAsync(id))
      .catch((e) => { console.error(`Nauwkeurigheidskaart: hike niet verwerkt (${e.message})`); return false; })
      .finally(() => { if (bezig.get(id) === p) bezig.delete(id); });
    bezig.set(id, p);
    return p;
  }

  /** Voor tests en afsluiten: wacht tot alle geplande verwerkingen klaar zijn. */
  async function wachtOpVerwerking() {
    while (bezig.size) await Promise.all([...bezig.values()]);
  }

  /** Alle afgeronde hikes die nog niet verwerkt zijn (bij opstarten). */
  function inhalen() {
    let verwerkt = 0;
    for (const id of repo.nkNietVerwerkt()) {
      try { if (verwerkHike(id)) verwerkt++; } catch (e) { console.error(`Nauwkeurigheidskaart: hike niet verwerkt (${e.message})`); }
    }
    return { verwerkt };
  }

  /** Antwoord voor de API: alleen zichtbare vakken, zonder sleutels, tijden of id's; wel `p` (aantal patrouille-bijdragen, opgeteld, ≥ 3) voor de tiktekst. */
  function kaart() {
    return { vakken: repo.nkCellen().filter(zichtbaar).map(celVoorApi), hikes: repo.nkAantalHikes(), celM: CEL_M };
  }

  return { verwerkHike, verwerkHikeAsync, planVerwerking, wachtOpVerwerking, inhalen, kaart, langsteTeamMs: () => langsteTeamMs };
}
