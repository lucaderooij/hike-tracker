import { generateTeamCode } from '../auth.js';
import { clockState, totalWithCorrections } from '../logic/clock.js';

export const TEAM_COLORS = ['rood', 'geel', 'blauw', 'groen'];
export const MAX_TEAMS = 4;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// R5: grenzen per instelling (inclusief), integer = alleen gehele getallen.
const SETTING_RULES = {
  radiusM: { min: 5, max: 50, msg: 'Afstreepstraal moet tussen 5 en 50 m liggen' },
  startRadiusM: { min: 10, max: 200, msg: 'Startstraal moet tussen 10 en 200 m liggen' },
  offRouteM: { min: 20, max: 500, msg: 'Afstand buiten de route moet tussen 20 en 500 m liggen' },
  offRouteMinutes: { min: 1, max: 30, msg: 'Tijd buiten de route moet tussen 1 en 30 minuten liggen' },
  alertMinutes: { min: 1, max: 60, msg: 'Meldingsdrempel moet tussen 1 en 60 minuten liggen' },
  lookahead: { min: 1, max: 50, integer: true, msg: 'Vooruitkijkvenster moet een geheel getal tussen 1 en 50 zijn' },
  mergeM: { min: 0, max: 50, msg: 'Samenvoegafstand moet tussen 0 en 50 m liggen' },
  maxSpeedMps: { min: 1, max: 100, msg: 'Maximale snelheid moet tussen 1 en 100 m/s liggen' },
  progressSlackM: { min: 0, max: 1000, msg: 'Voortgangsmarge moet tussen 0 en 1000 m liggen' },
  progressWindowM: { min: 0, max: 500, msg: 'Voortgangsvenster moet tussen 0 en 500 m liggen' },
  maxAccuracyM: { min: 1, max: 200, msg: 'Maximale onnauwkeurigheid moet tussen 1 en 200 m liggen' },
  matchToleranceM: { min: 1, max: 200, msg: 'Matchtolerantie moet tussen 1 en 200 m liggen' },
  // Uitbreiding Taak 12: afgeronde routetechniek tonen aan patrouilles (aan/uit).
  techniqueMarkers: { boolean: true, msg: 'Ongeldige waarde voor routetechniek tonen' },
};

export function validateSettings(settings) {
  if (settings == null || typeof settings !== 'object' || Array.isArray(settings)) fail(400, 'Ongeldige instellingen');
  const out = {};
  for (const [k, v] of Object.entries(settings)) {
    const rule = SETTING_RULES[k];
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

export function createHikeService({ repo, now, realtime, walkGraph }) {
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
    for (const t of repo.listTeams(hikeId)) {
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
          teamCount: repo.listTeams(h.id).length, fastest: fastest(h.id) }));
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
          for (const t of repo.listTeams(src.id)) {
            repo.createTeam({ hikeId: id, name: t.name, color: t.color, code: uniqueCode() });
          }
        }
        repo.log(id, actor, 'hike.create', src ? { name: n, copyFrom: src.id } : { name: n }, now());
        return id;
      });
    },

    detail(id) {
      const hike = getHike(id);
      return { hike, checkpoints: repo.listCheckpoints(hike.id), teams: repo.listTeams(hike.id) };
    },

    update(id, body = {}, actor) {
      const hike = getHike(id);
      if (hike.status === 'finished') fail(409, 'Hike is afgerond');
      const patch = {};
      if (body.name !== undefined) patch.name = cleanName(body.name, 'Naam is verplicht');
      if (body.date !== undefined) patch.date = typeof body.date === 'string' && body.date.trim() ? body.date.trim() : null;
      if (body.settings !== undefined) patch.settings = validateSettings(body.settings);
      repo.transaction(() => {
        repo.updateHike(hike.id, patch);
        repo.log(hike.id, actor, 'hike.update', patch, now());
      });
    },

    activate(id, actor) {
      const hike = getHike(id);
      if (hike.status === 'active') return;
      if (hike.status !== 'concept') fail(409, 'Alleen een concept kan geactiveerd worden');
      if (!hike.route || !repo.listTeams(hike.id).length) fail(400, 'Route of teams ontbreken');
      ensureNoOtherActive(hike.id);
      repo.transaction(() => { setStatus(hike.id, 'active'); repo.log(hike.id, actor, 'activate', null, now()); });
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
        for (const t of repo.listTeams(hike.id)) {
          const st = clockState(repo.listClockEvents(t.id), at);
          if (st.status === 'running' || st.status === 'paused') {
            repo.insertClockEvent({ teamId: t.id, type: 'stop', at, by: actor ?? null });
            stopped.push(t.id);
          }
        }
        repo.setHikeStatus(hike.id, 'finished', at);
        repo.log(hike.id, actor, 'finish', { stoppedTeams: stopped }, at);
      });
      realtime?.setActiveHike(null);
      realtime?.emitHike?.(hike.id, { id: hike.id, status: 'finished' });
    },

    reopen(id, actor) {
      const hike = getHike(id);
      if (hike.status !== 'finished') fail(409, 'Alleen een afgeronde hike kan heropend worden');
      ensureNoOtherActive(hike.id);
      repo.transaction(() => { setStatus(hike.id, 'active'); repo.log(hike.id, actor, 'reopen', null, now()); });
      realtime?.setActiveHike(hike.id);
      realtime?.emitHike?.(hike.id, { id: hike.id, status: 'active' });
    },

    remove(id) {
      const hike = getHike(id);
      if (hike.status === 'active') fail(409, 'Een actieve hike kan niet verwijderd worden');
      repo.deleteHike(hike.id); // action_log cascadeert mee; loggen heeft hier geen zin
    },

    createTeam(hikeId, { name, color } = {}, actor) {
      const hike = getHike(hikeId);
      if (hike.status !== 'concept') fail(409, 'Teams kunnen alleen in concept worden aangepast');
      const n = cleanName(name, 'Teamnaam is verplicht (max. 40 tekens)', 40);
      if (!TEAM_COLORS.includes(color)) fail(400, 'Ongeldige kleur');
      const teams = repo.listTeams(hike.id);
      if (teams.length >= MAX_TEAMS) fail(400, 'Maximaal 4 teams');
      if (teams.some((t) => t.color === color)) fail(409, 'Kleur is al in gebruik');
      return repo.transaction(() => {
        const code = uniqueCode();
        const teamId = repo.createTeam({ hikeId: hike.id, name: n, color, code });
        repo.log(hike.id, actor, 'team.create', { teamId, name: n, color }, now());
        return { id: teamId, code };
      });
    },

    updateTeam(id, { name } = {}, actor) {
      const team = getTeam(id);
      if (getHike(team.hikeId).status === 'finished') fail(409, 'Hike is afgerond');
      const n = cleanName(name, 'Teamnaam is verplicht (max. 40 tekens)', 40);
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

    newCode(id, actor) {
      const team = getTeam(id);
      if (getHike(team.hikeId).status === 'finished') fail(409, 'Hike is afgerond');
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
