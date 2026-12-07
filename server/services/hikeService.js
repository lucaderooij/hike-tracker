import { generateTeamCode } from '../auth.js';
import { clockState, totalWithCorrections } from '../logic/clock.js';
import { SOORTEN, powerupSettings } from '../logic/powerups.js';
import { gpsAdaptiefToegestaan } from '../config.js';
import { randomBytes } from 'node:crypto';
import { qrInstellingen } from '../logic/qr.js';

export const TEAM_COLORS = ['rood', 'geel', 'blauw', 'groen', 'oranje', 'paars'];
export const MAX_TEAMS = 6;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
// Ronde 2 Taak 8: een afgeronde hike is alleen-lezen.
export const ARCHIVED_MSG = 'Deze hike is afgerond en kan niet meer worden gewijzigd.';

// R5: grenzen per instelling (inclusief), integer = alleen gehele getallen.
const SETTING_RULES = {
  radiusM: { min: 5, max: 50, msg: 'Afstreepstraal moet tussen 5 en 50 m liggen' },
  startRadiusM: { min: 10, max: 200, msg: 'Klok start op afstand van de start moet tussen 10 en 200 m liggen' },
  offRouteM: { min: 20, max: 500, msg: 'Afstand buiten de route moet tussen 20 en 500 m liggen' },
  offRouteMinutes: { min: 1, max: 30, msg: 'Tijd buiten de route moet tussen 1 en 30 minuten liggen' },
  alertMinutes: { min: 1, max: 60, msg: 'Melding na stilstand moet tussen 1 en 60 minuten liggen' },
  lookahead: { min: 1, max: 50, integer: true, msg: 'Checkpoints vooruit moet een geheel getal tussen 1 en 50 zijn' },
  mergeM: { min: 0, max: 50, msg: 'Kruispunten samenvoegen binnen moet tussen 0 en 50 m liggen' },
  maxSpeedMps: { min: 1, max: 100, msg: 'Hoogste loopsnelheid moet tussen 1 en 100 m/s liggen' },
  progressSlackM: { min: 0, max: 1000, msg: 'Extra afstand bovenop de loopsnelheid moet tussen 0 en 1000 m liggen' },
  progressWindowM: { min: 0, max: 500, msg: 'Ruimte vóór en achter de patrouille moet tussen 0 en 500 m liggen' },
  maxAccuracyM: { min: 1, max: 200, msg: 'Negeer locaties die onzekerder zijn dan moet tussen 1 en 200 m liggen' },
  matchToleranceM: { min: 1, max: 200, msg: 'Marge voor kruispunten en voortgang moet tussen 1 en 200 m liggen' },
  // Uitbreiding Taak 12: afgeronde routetechniek tonen aan patrouilles (aan/uit).
  techniqueMarkers: { boolean: true, msg: 'Ongeldige waarde voor routetechniek tonen' },
  // Ronde 2 Taak 10: live kaart voor patrouilles aan/uit (F12).
  patrolMap: { boolean: true, msg: 'Ongeldige waarde voor live kaart voor patrouilles' },
  // Ronde 2 Taak 15 (K9).
  wedstrijd: { boolean: true, msg: 'Ongeldige waarde voor wedstrijdmodus' },
  afstandOverWeg: { boolean: true, msg: 'Ongeldige waarde voor afstand over de weg' },
  // Na ronde 3: afstrepen per locatie aanpassen aan de GPS-nauwkeurigheid (server/logic/adaptief.js). Ontbreekt → uit.
  gpsAdaptief: { boolean: true, msg: 'Ongeldige waarde voor afstrepen aanpassen aan de GPS' },
  // Ronde 5 Taak 5 (P8): +10 m afstreepstraal bij checkpoints met hoog risico.
  risicoStraal: { boolean: true, msg: 'Ongeldige waarde voor ruimere straal bij hoog risico' },
  // Ronde 6 Taak 2 (J13, Q9): drempel van "Alles met kans ≥ X % overnemen" in procenten. Ontbreekt → 90.
  voorstelDrempel: { min: 50, max: 99, integer: true, msg: 'Drempel moet tussen 50 en 99 % liggen' },
  // Ronde 6 Taak 5 (Q5): waarschuwing aan de patrouille zoveel minuten vóór het einde van de maximale posttijd. Ontbreekt → 2.
  postWaarschuwMin: { min: 1, max: 10, integer: true, msg: 'Waarschuwing vóór het einde van de post moet tussen 1 en 10 minuten liggen' },
};
export const MAX_WEDSTRIJD = 150;
/** Wedstrijdnummer: geheel getal 0–9999 als tekst ("07" → 7), anders null. */
export const wedstrijdNummer = (v) => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  if (!/^\d{1,4}$/.test(s)) return null;
  return Number(s);
};
export const WEDSTRIJD_LOCKED_MSG = 'De wedstrijdmodus kan alleen worden gewijzigd in een concept.';
/** Ronde 3 Taak 4 (L3): omzetten met patrouilles vraagt een bevestiging (`verwijderPatrouilles: <aantal dat de leiding zag>`). */
export const AANTAL_VERANDERD_MSG = 'Het aantal patrouilles is veranderd. Laad de pagina opnieuw.';
export const wedstrijdBevestigMsg = (n) =>
  `Bij omzetten van de wedstrijdmodus ${n === 1 ? 'wordt 1 patrouille' : `${n} patrouilles worden`} verwijderd. Bevestig dit eerst.`;

// Ronde 2 Taak 11: { opRoute|welkKruispunt|terugNaarLaatste: { aan?: boolean, strafMin?: geheel 0–60 } } (gedeeltelijk mag).
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
function validatePowerups(v) {
  if (!isObj(v)) fail(400, 'Ongeldige instelling voor power-ups');
  const out = {};
  for (const [soort, p] of Object.entries(v)) {
    if (!SOORTEN.includes(soort) || !isObj(p)) fail(400, 'Ongeldige instelling voor power-ups');
    const o = {};
    if (p.aan !== undefined) { if (typeof p.aan !== 'boolean') fail(400, 'Ongeldige waarde voor power-up aan/uit'); o.aan = p.aan; }
    if (p.strafMin !== undefined) {
      if (!Number.isInteger(p.strafMin) || p.strafMin < 0 || p.strafMin > 60) fail(400, 'Straftijd moet een geheel aantal minuten tussen 0 en 60 zijn');
      o.strafMin = p.strafMin;
    }
    out[soort] = o;
  }
  return out;
}

// Ronde 5 Taak 2 (I3, P1–P4): { aan?, codes?: 'een'|'twee', minLooptijd?: { aan?, minuten?: null|5–600 }, gpsControle?: { aan? },
// wisselCode?: { aan? }, leidingScant?: { aan? } } (gedeeltelijk mag). Geen routecontrole.
const QR_SUB = ['minLooptijd', 'gpsControle', 'wisselCode', 'leidingScant'];
export function validateQr(v) {
  if (!isObj(v)) fail(400, 'Ongeldige instelling voor QR');
  const out = {};
  const aanUit = (x) => { if (typeof x !== 'boolean') fail(400, 'Ongeldige waarde voor een QR-schakelaar'); return x; };
  for (const [k, w] of Object.entries(v)) {
    if (k === 'aan') out.aan = aanUit(w);
    else if (k === 'codes') {
      if (w !== 'een' && w !== 'twee') fail(400, 'Kies één code of twee codes');
      out.codes = w;
    } else if (QR_SUB.includes(k)) {
      if (!isObj(w)) fail(400, 'Ongeldige instelling voor QR');
      const o = {};
      for (const [kk, ww] of Object.entries(w)) {
        if (kk === 'aan') o.aan = aanUit(ww);
        else if (kk === 'minuten' && k === 'minLooptijd') {
          if (ww !== null && (!Number.isInteger(ww) || ww < 5 || ww > 600)) fail(400, 'Minimale looptijd moet een geheel aantal minuten tussen 5 en 600 zijn');
          o.minuten = ww;
        } else fail(400, 'Onbekende instelling voor QR');
      }
      out[k] = o;
    } else fail(400, 'Onbekende instelling voor QR');
  }
  return out;
}

/** Nieuwe geheime QR-sleutel (P3): 32 willekeurige bytes. */
export const nieuweQrSleutel = () => randomBytes(32).toString('base64url');

export function validateSettings(settings) {
  if (settings == null || typeof settings !== 'object' || Array.isArray(settings)) fail(400, 'Ongeldige instellingen');
  const out = {};
  for (const [k, v] of Object.entries(settings)) {
    const rule = SETTING_RULES[k];
    if (k === 'powerups') { out[k] = validatePowerups(v); continue; }
    if (k === 'qr') { out[k] = validateQr(v); continue; }
    if (!rule) continue; // onbekende sleutels negeren
    if (rule.boolean) { if (typeof v !== 'boolean') fail(400, rule.msg); out[k] = v; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < rule.min || v > rule.max
      || (rule.integer && !Number.isInteger(v))) fail(400, rule.msg);
    out[k] = v;
  }
  return out;
}

const cleanName = (v, msg, max = 80) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < 1 || s.length > max) fail(400, msg);
  return s;
};

export function createHikeService({ repo, now, realtime, walkGraph, nauwkeurigheidKaart, risico = null, voorstelService = null, postPauze = null }) {
  const getHike = (id) => repo.getHike(Number(id)) ?? fail(404, 'Niet gevonden');
  const getTeam = (id) => repo.getTeam(Number(id)) ?? fail(404, 'Niet gevonden');

  const uniqueCode = () => {
    for (;;) { const c = generateTeamCode(); if (!repo.getTeamByCode(c)) return c; }
  };

  const ensureNoOtherActive = (id) => {
    const a = repo.getActiveHike();
    if (a && a.id !== id) fail(409, 'Er is al een actieve hike');
  };
  const setStatus = (id, status) => {
    try { repo.setHikeStatus(id, status, now()); } catch (e) {
      if (/UNIQUE/i.test(e.message)) fail(409, 'Er is al een actieve hike');
      throw e;
    }
  };

  const fastest = (hikeId) => {
    let best = null;
    for (const t of repo.actieveTeams(hikeId)) {
      const st = clockState(repo.listClockEvents(t.id), now());
      if (st.status !== 'finished') continue;
      const totalMs = totalWithCorrections(st.elapsedMs, repo.listCorrections(t.id));
      if (!best || totalMs < best.totalMs) best = { teamName: t.name, totalMs };
    }
    return best;
  };

  return {
    list() {
      return repo.listHikes()
        .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || b.id - a.id)
        .map((h) => ({ id: h.id, name: h.name, date: h.date, status: h.status,
          teamCount: repo.actieveTeams(h.id).length, fastest: fastest(h.id) }));
    },

    create({ name, date, copyFrom } = {}, actor) {
      const n = cleanName(name, 'Naam is verplicht');
      const d = typeof date === 'string' && date.trim() ? date.trim() : null;
      const src = copyFrom != null ? getHike(copyFrom) : null;
      return repo.transaction(() => {
        const id = repo.createHike({ name: n, date: d, settings: src?.settings ?? {}, createdAt: now() });
        if (src) {
          if (src.route) repo.setRoute(id, src.route, src.routeLengthM);
          repo.replaceCheckpoints(id, repo.listCheckpoints(src.id));
          // Ronde 2 Taak 15: een wedstrijd-hike kopieert de instellingen, niet de (genummerde) patrouilles.
          if (src.settings?.wedstrijd !== true) for (const t of repo.listTeams(src.id)) {
            repo.createTeam({ hikeId: id, name: t.name, color: t.color, code: uniqueCode() });
          }
        }
        repo.log(id, actor, 'hike.create', src ? { name: n, copyFrom: src.id } : { name: n }, now());
        return id;
      });
    },

    detail(id) {
      const hike = getHike(id);
      // Ronde 4 Taak 12: welke functies de beheerpagina mag tonen (schakelaar adaptief afstrepen alleen met HT_GPS_ADAPTIEF=1).
      return { hike, checkpoints: repo.listCheckpoints(hike.id), teams: repo.listTeams(hike.id),
        functies: { gpsAdaptief: gpsAdaptiefToegestaan() } };
    },

    update(id, body = {}, actor) {
      const hike = getHike(id);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      const patch = {};
      if (body.name !== undefined) patch.name = cleanName(body.name, 'Naam is verplicht');
      if (body.date !== undefined) patch.date = typeof body.date === 'string' && body.date.trim() ? body.date.trim() : null;
      if (body.settings !== undefined) patch.settings = validateSettings(body.settings);
      // Ronde 4 Taak 12: zonder de vlag negeren we gpsAdaptief; de opgeslagen waarde blijft staan (settings worden samengevoegd).
      if (patch.settings && !gpsAdaptiefToegestaan()) delete patch.settings.gpsAdaptief;
      // Ronde 2 Taak 15 (K9), aangepast in ronde 3 Taak 4 (L3): wedstrijdmodus alleen wijzigen in een concept, beide kanten op.
      // Zijn er patrouilles, dan alleen met `verwijderPatrouilles` = het huidige aantal (wat de leiding in de vraag zag);
      // die worden in dezelfde transactie verwijderd. Ander aantal (intussen gewijzigd) of `true` → 409, niets verwijderd.
      // Aanzetten zet afstand over de weg uit.
      const wasWedstrijd = hike.settings?.wedstrijd === true;
      let teVerwijderen = [];
      if (patch.settings && 'wedstrijd' in patch.settings && patch.settings.wedstrijd !== wasWedstrijd) {
        if (hike.status !== 'concept') fail(409, WEDSTRIJD_LOCKED_MSG);
        teVerwijderen = repo.listTeams(hike.id);
        if (teVerwijderen.length && body.verwijderPatrouilles === undefined) fail(409, wedstrijdBevestigMsg(teVerwijderen.length));
        if (teVerwijderen.length && body.verwijderPatrouilles !== teVerwijderen.length) fail(409, AANTAL_VERANDERD_MSG);
        if (patch.settings.wedstrijd && !('afstandOverWeg' in patch.settings)) patch.settings.afstandOverWeg = false;
      }
      // Ronde 2 Taak 11: per power-up samenvoegen, zodat een gedeeltelijke wijziging de andere waarden houdt.
      if (patch.settings?.powerups) {
        const cur = powerupSettings(hike.settings);
        patch.settings.powerups = Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { ...v, ...(patch.settings.powerups[k] ?? {}) }]));
      }
      // Ronde 5 Taak 2: per onderdeel samenvoegen (zoals power-ups).
      if (patch.settings?.qr) {
        const cur = qrInstellingen(hike.settings), nw = patch.settings.qr;
        patch.settings.qr = { ...cur, ...nw,
          ...Object.fromEntries(['minLooptijd', 'gpsControle', 'wisselCode', 'leidingScant'].map((k) => [k, { ...cur[k], ...(nw[k] ?? {}) }])) };
      }
      repo.transaction(() => {
        // Sleutel bij het aanzetten van QR (P3); bestaat hij al, dan blijft hij (alleen "nieuwe codes" vervangt hem).
        if (patch.settings?.qr?.aan && !repo.qrSleutel(hike.id)) repo.setQrSleutel(hike.id, nieuweQrSleutel());
        if (teVerwijderen.length) {
          // Contacten, aanmelding, fixes enz. gaan mee via ON DELETE CASCADE; tokens werken daarna niet meer (team bestaat niet).
          for (const t of teVerwijderen) repo.deleteTeam(t.id);
          repo.log(hike.id, actor, 'team.delete-all', { aantal: teVerwijderen.length }, now());
        }
        repo.updateHike(hike.id, patch);
        repo.log(hike.id, actor, 'hike.update', patch, now());
      });
      // Ronde 2 Taak 10: open patrouilleschermen direct bijwerken (terugval: de poll van /patrol/status, elke 25 s, na een mislukte sync elke 10 s).
      if (patch.settings && 'patrolMap' in patch.settings && patch.settings.patrolMap !== (hike.settings?.patrolMap !== false)) {
        realtime?.emitPatrolMap?.(repo.listTeams(hike.id).map((t) => t.id), patch.settings.patrolMap);
      }
    },

    activate(id, actor) {
      const hike = getHike(id);
      if (hike.status === 'active') return;
      if (hike.status !== 'concept') fail(409, 'Alleen een concept kan geactiveerd worden');
      if (!hike.route || !repo.listTeams(hike.id).length) fail(400, 'Route of teams ontbreken');
      ensureNoOtherActive(hike.id);
      repo.transaction(() => {
        const at = now();
        setStatus(hike.id, 'active');
        risico?.zetVoorHike(hike.id, { alleenOntbrekend: true }); // Ronde 5 Taak 5 (P8): alleen als de klasse nog ontbreekt
        const uitgezet = repo.disableUnclaimed(hike.id, at); // F14: niet-geclaimde patrouilles doen niet mee
        repo.log(hike.id, actor, 'activate', uitgezet ? { disabledTeams: uitgezet } : null, at);
      });
      realtime?.setActiveHike(hike.id);
      realtime?.emitHike?.(hike.id, { id: hike.id, status: 'active' });
      walkGraph?.ensure(hike.id).catch(() => {}); // achtergrond; activeren wacht hier nooit op
    },

    finish(id, actor) {
      const hike = getHike(id);
      if (hike.status !== 'active') fail(409, 'Alleen een actieve hike kan afgerond worden');
      const at = now();
      repo.transaction(() => {
        const stopped = [];
        // Eindreview: alleen meedoende (aangezette) patrouilles; een uitgezette patrouille krijgt geen stop.
        for (const t of repo.actieveTeams(hike.id)) {
          const st = clockState(repo.listClockEvents(t.id), at);
          if (st.status === 'running' || st.status === 'paused') {
            repo.insertClockEvent({ teamId: t.id, type: 'stop', at, by: actor ?? null });
            stopped.push(t.id);
          }
        }
        repo.setHikeStatus(hike.id, 'finished', at);
        repo.wisPersoonsgegevens(hike.id, { metLosseLeiding: true }); // F19: namen + telefoonnummers direct weg
        repo.log(hike.id, actor, 'finish', { stoppedTeams: stopped }, at);
        // Ronde 5 Taak 6 (P9): voorstellen na de hike; de run staat al op 'bezig', zodat een herstart hem inhaalt.
        repo.zetVoorstelRun(hike.id, { status: 'bezig', gestartOp: at });
      });
      // Ronde 6 Taak 5: open postbezoeken (ook een lopende postpauze) dicht met reden 'klok'.
      for (const t of repo.actieveTeams(hike.id)) { try { postPauze?.sync(t.id, at); } catch (e) { console.error('postPauze', e); } }
      realtime?.setActiveHike(null);
      realtime?.emitHike?.(hike.id, { id: hike.id, status: 'finished' });
      // Ronde 4 Taak 4: anonieme bijdrage aan de nauwkeurigheidskaart; een fout hier mag het afronden niet breken
      // (inhalen bij opstarten probeert het opnieuw).
      nauwkeurigheidKaart?.planVerwerking(hike.id); // ná het antwoord, met pauzes tussen de patrouilles
      voorstelService?.planVerwerking(hike.id); // idem; het antwoord van finish wacht hier niet op
    },

    remove(id) {
      const hike = getHike(id);
      if (hike.status === 'active') fail(409, 'Een actieve hike kan niet verwijderd worden');
      repo.transaction(() => {
        // Ronde 4 Taak 4 fixronde 1: het id komt vrij (geen AUTOINCREMENT); de kaartbijdrage blijft (M5) onder een negatief id.
        repo.nkHernummer(hike.id);
        repo.deleteVoorstelRun(hike.id); // Ronde 5 Taak 6: geen foreign key (id wordt hergebruikt)
        repo.deleteHike(hike.id); // action_log cascadeert mee; loggen heeft hier geen zin
      });
    },

    createTeam(hikeId, { name, color } = {}, actor) {
      const hike = getHike(hikeId);
      if (hike.status !== 'concept') fail(409, 'Teams kunnen alleen in concept worden aangepast');
      if (hike.settings?.wedstrijd === true) fail(400, "Gebruik 'Patrouilles toevoegen' in de wedstrijdmodus");
      const n = cleanName(name, 'Teamnaam is verplicht (max. 40 tekens)', 40);
      const teams = repo.listTeams(hike.id);
      if (teams.length >= MAX_TEAMS) fail(400, 'Maximaal 6 patrouilles');
      // Geen kleur meegegeven → eerste vrije kleur in de vaste volgorde (K10).
      if (color == null || color === '') color = TEAM_COLORS.find((c) => !teams.some((t) => t.color === c));
      if (!TEAM_COLORS.includes(color)) fail(400, 'Ongeldige kleur');
      if (teams.some((t) => t.color === color)) fail(409, 'Kleur is al in gebruik');
      return repo.transaction(() => {
        const code = uniqueCode();
        const teamId = repo.createTeam({ hikeId: hike.id, name: n, color, code });
        repo.log(hike.id, actor, 'team.create', { teamId, name: n, color }, now());
        return { id: teamId, code };
      });
    },

    /** Ronde 2 Taak 15 (K9): in wedstrijdmodus `aantal` patrouilles vanaf `vanNummer`, naam = nummer, kleur 'geen'. Alles of niets. */
    createTeamsBulk(hikeId, { aantal, vanNummer } = {}, actor) {
      const hike = getHike(hikeId);
      if (hike.status !== 'concept') fail(409, hike.status === 'finished' ? ARCHIVED_MSG : 'Teams kunnen alleen in concept worden aangepast');
      if (hike.settings?.wedstrijd !== true) fail(400, 'Patrouilles in één keer toevoegen kan alleen in de wedstrijdmodus');
      if (!Number.isInteger(aantal) || aantal < 1 || aantal > MAX_WEDSTRIJD) fail(400, `Aantal moet een geheel getal van 1 tot ${MAX_WEDSTRIJD} zijn`);
      if (!Number.isInteger(vanNummer) || vanNummer < 0 || vanNummer > 9999) fail(400, 'Eerste nummer moet een geheel getal van 0 tot 9999 zijn');
      if (vanNummer + aantal - 1 > 9999) fail(400, 'Het hoogste nummer mag niet boven 9999 komen');
      const teams = repo.listTeams(hike.id);
      if (teams.length + aantal > MAX_WEDSTRIJD) fail(400, `Maximaal ${MAX_WEDSTRIJD} patrouilles (er zijn er nu ${teams.length})`);
      const bestaand = new Set(teams.map((t) => wedstrijdNummer(t.name)).filter((n) => n != null));
      for (let i = 0; i < aantal; i++) {
        if (bestaand.has(vanNummer + i)) fail(400, `Nummer ${vanNummer + i} bestaat al`);
      }
      return repo.transaction(() => {
        const out = [];
        for (let i = 0; i < aantal; i++) {
          const name = String(vanNummer + i);
          const code = uniqueCode();
          out.push({ id: repo.createTeam({ hikeId: hike.id, name, color: 'geen', code }), name, code });
        }
        repo.log(hike.id, actor, 'team.bulk', { aantal, vanNummer }, now());
        return { teams: out };
      });
    },

    updateTeam(id, { name } = {}, actor) {
      const team = getTeam(id);
      const hike = getHike(team.hikeId);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      let n = cleanName(name, 'Teamnaam is verplicht (max. 40 tekens)', 40);
      // Ronde 2 Taak 15: in de wedstrijdmodus is de naam een uniek nummer (0–9999), genormaliseerd opgeslagen.
      if (hike.settings?.wedstrijd === true) {
        const nr = wedstrijdNummer(n);
        if (nr == null) fail(400, 'In de wedstrijdmodus is de naam een nummer van 0 tot 9999');
        if (repo.listTeams(hike.id).some((t) => t.id !== team.id && wedstrijdNummer(t.name) === nr)) fail(400, `Nummer ${nr} bestaat al`);
        n = String(nr);
      }
      repo.transaction(() => {
        repo.updateTeam(team.id, { name: n });
        repo.log(team.hikeId, actor, 'team.update', { teamId: team.id, name: n }, now());
      });
    },

    deleteTeam(id, actor) {
      const team = getTeam(id);
      if (getHike(team.hikeId).status !== 'concept') fail(409, 'Teams kunnen alleen in concept worden aangepast');
      repo.transaction(() => {
        repo.deleteTeam(team.id);
        repo.log(team.hikeId, actor, 'team.delete', { teamId: team.id, name: team.name }, now());
      });
    },

    /** Ronde 2 Taak 9 (K6): team aan- of uitzetten, alleen bij een actieve hike. Aanzetten claimt niet. */
    setTeamEnabled(id, enabled, actor) {
      const team = getTeam(id);
      const status = getHike(team.hikeId).status;
      if (status === 'finished') fail(409, ARCHIVED_MSG);
      if (status !== 'active') fail(409, 'Aan- en uitzetten kan alleen bij een actieve hike');
      const at = now();
      repo.transaction(() => {
        repo.setTeamDisabled(team.id, enabled ? null : (team.disabledAt ?? at));
        repo.log(team.hikeId, actor, enabled ? 'team.enable' : 'team.disable', { teamId: team.id }, at);
      });
      realtime?.emitHike?.(team.hikeId, { id: team.hikeId, status, teamsChanged: true });
    },

    /** Ronde 2 eindreview: alle uitgezette patrouilles van een actieve hike in één keer aanzetten (claimt niet). */
    enableAllTeams(hikeId, actor) {
      const hike = getHike(hikeId);
      if (hike.status === 'finished') fail(409, ARCHIVED_MSG);
      if (hike.status !== 'active') fail(409, 'Aan- en uitzetten kan alleen bij een actieve hike');
      const at = now();
      const uit = repo.listTeams(hike.id).filter((t) => t.disabledAt != null);
      if (uit.length) {
        repo.transaction(() => {
          for (const t of uit) repo.setTeamDisabled(t.id, null);
          repo.log(hike.id, actor, 'team.enable-all', { teamIds: uit.map((t) => t.id) }, at);
        });
        realtime?.emitHike?.(hike.id, { id: hike.id, status: hike.status, teamsChanged: true });
      }
      return { aangezet: uit.length };
    },

    newCode(id, actor) {
      const team = getTeam(id);
      if (getHike(team.hikeId).status === 'finished') fail(409, ARCHIVED_MSG);
      return repo.transaction(() => {
        const code = uniqueCode();
        repo.updateTeam(team.id, { code });
        repo.log(team.hikeId, actor, 'team.new-code', { teamId: team.id }, now());
        return { code };
      });
    },

    getTeam,
  };
}
