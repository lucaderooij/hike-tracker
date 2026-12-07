import { wisPersoonsgegevens } from './privacy.js';
import { QR_DEFAULT } from '../logic/qr.js';
export const DEFAULT_SETTINGS = Object.freeze({
  radiusM: 15, alertMinutes: 5, lookahead: 8, mergeM: 5, maxAccuracyM: 50, matchToleranceM: 12,
  maxSpeedMps: 3, progressSlackM: 75, progressWindowM: 40, startRadiusM: 30, offRouteM: 50, offRouteMinutes: 3,
  techniqueMarkers: false,
  patrolMap: true, // Ronde 2 Taak 10: live kaart voor patrouilles (ontbreekt bij oude hikes → telt als aan)
  // Ronde 2 Taak 11 (K7): power-ups, standaard uit (ontbreekt bij oude hikes → telt ook als uit).
  // Ronde 2 Taak 15 (K9): wedstrijdmodus (ontbreekt → uit) en afstand over de weg (ontbreekt → aan).
  wedstrijd: false, afstandOverWeg: true,
  // Ronde 5 Taak 2 (P1): QR bij start en finish, standaard uit (ontbreekt bij oude hikes → ook uit).
  qr: QR_DEFAULT,
  // Ronde 5 Taak 5 (P8): +10 m bij hoog risico, standaard aan.
  risicoStraal: true,
  powerups: { opRoute: { aan: false, strafMin: 5 }, welkKruispunt: { aan: false, strafMin: 5 }, terugNaarLaatste: { aan: false, strafMin: 10 } },
});

const parse = (s) => (s == null ? null : JSON.parse(s));
const num = (v) => (typeof v === 'bigint' ? Number(v) : v);

const hikeRow = (r) => r && {
  id: r.id, name: r.name, date: r.date, status: r.status,
  settings: parse(r.settings_json), route: parse(r.route_json), routeLengthM: r.route_length_m,
  createdAt: r.created_at, finishedAt: r.finished_at,
};
const cpRow = (r) => r && {
  id: r.id, hikeId: r.hike_id, seq: r.seq, lat: r.lat, lon: r.lon,
  routeDistanceM: r.route_distance_m, source: r.source, osmNodeId: r.osm_node_id,
  techniqueLabel: r.technique_label ?? null,
  // Ronde 5 Taak 5: risicoklasse (null = onbekend) en redenen (codes, zie server/logic/risico.js).
  risico: r.risico ?? null, risicoRedenen: r.risico_redenen ? JSON.parse(r.risico_redenen) : [],
  // Ronde 6 Taak 3: post (J1) en de instellingen (blijven bewaard als de post uit gaat).
  post: r.post === 1, postInstellingen: r.post_instellingen ? JSON.parse(r.post_instellingen) : null,
};
const postBezoekRow = (r) => ({ id: num(r.id), hikeId: num(r.hike_id), teamId: num(r.team_id), checkpointId: num(r.checkpoint_id),
  soort: r.soort, reden: r.reden ?? null, at: num(r.at), by: r.by ?? null });
// Ronde 2 Taak 13: chatbericht naar buiten (nooit een telefoonnummer).
const messageRow = (r) => r && { id: num(r.id), hikeId: num(r.hike_id), van: { naam: r.van_naam, contactId: r.van_contact_id == null ? null : num(r.van_contact_id) },
  aan: { soort: r.aan_soort, id: r.aan_id == null ? null : num(r.aan_id), naam: r.aan_naam ?? null }, tekst: r.tekst, at: num(r.at) };
const teamRow = (r) => r && { id: r.id, hikeId: r.hike_id, name: r.name, color: r.color, code: r.code,
  claimedAt: r.claimed_at ?? null, disabledAt: r.disabled_at ?? null };
const fixRow = (r) => r && {
  id: r.id, hikeId: r.hike_id, teamId: r.team_id, leidingName: r.leiding_name,
  lat: r.lat, lon: r.lon, accuracy: r.accuracy, ts: r.ts, receivedAt: r.received_at,
};
const nkRow = (r) => r && { sleutel: r.sleutel, lat: r.lat, lon: r.lon, n: r.n, bijdragen: r.bijdragen,
  gemeld: JSON.parse(r.gemeld_json), gemeten: JSON.parse(r.gemeten_json) };
const hitRow = (r) => ({ id: r.id, teamId: r.team_id, checkpointSeq: r.checkpoint_seq, at: r.at, bron: r.bron ?? null });
// Ronde 5 Taak 6: voorstellen na de hike.
const voorstelRow = (r) => r && { id: num(r.id), hikeId: num(r.hike_id), teamId: num(r.team_id), checkpointSeq: r.checkpoint_seq, at: num(r.at),
  kans: r.kans, afstandM: r.afstand_m, locaties: r.locaties, methode: r.methode, status: r.status, beslistDoor: r.beslist_door, beslistOp: r.beslist_op };
const runRow = (r) => r && { hikeId: num(r.hike_id), status: r.status, gestartOp: r.gestart_op, klaarOp: r.klaar_op, ms: r.ms, fout: r.fout };
const ovRow = (r) => ({ teamId: r.team_id, checkpointSeq: r.checkpoint_seq, status: r.status, by: r.by, at: r.at });
const clockRow = (r) => ({ id: r.id, teamId: r.team_id, type: r.type, at: r.at, by: r.by });
const corrRow = (r) => ({ id: r.id, teamId: r.team_id, deltaMs: r.delta_ms, reason: r.reason, by: r.by, at: r.at });
const alertRow = (r) => ({
  id: r.id, teamId: r.team_id, kind: r.kind ?? 'no_checkpoint', refAt: r.ref_at, n: r.n, createdAt: r.created_at,
  dismissedAt: r.dismissed_at, dismissedBy: r.dismissed_by,
});
const scanRow = (r) => ({ id: num(r.id), hikeId: num(r.hike_id), teamId: r.team_id == null ? null : num(r.team_id),
  teamName: r.team_name ?? null, soort: r.soort, resultaat: r.resultaat, door: r.door, lat: r.lat, lon: r.lon, accuracy: r.accuracy,
  afstandM: r.afstand_m, melding: r.melding, gezienOp: r.gezien_op, gezienDoor: r.gezien_door, at: num(r.at) });
const logRow = (r) => ({
  id: r.id, hikeId: r.hike_id, actor: r.actor, action: r.action, detail: parse(r.detail_json), at: r.at,
});

const HIKE_COLS = { name: 'name', date: 'date', routeLengthM: 'route_length_m' };
const CP_COLS = { seq: 'seq', lat: 'lat', lon: 'lon', routeDistanceM: 'route_distance_m', source: 'source', osmNodeId: 'osm_node_id',
  techniqueLabel: 'technique_label', risico: 'risico', risicoRedenen: 'risico_redenen' };
const TEAM_COLS = { name: 'name', color: 'color', code: 'code' };

export function createRepo(db) {
  // Nestbare transactie: alleen de buitenste doet BEGIN/COMMIT/ROLLBACK, binnenste gebruiken SAVEPOINTs.
  let depth = 0;
  const tx = (fn) => {
    const outer = depth === 0;
    const sp = `sp${depth}`;
    db.exec(outer ? 'BEGIN' : `SAVEPOINT ${sp}`);
    depth++;
    try {
      const r = fn();
      db.exec(outer ? 'COMMIT' : `RELEASE ${sp}`);
      return r;
    } catch (e) {
      db.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
      throw e;
    } finally {
      depth--;
    }
  };
  const ins = (sql, ...args) => num(db.prepare(sql).run(...args).lastInsertRowid);
  const one = (sql, ...args) => db.prepare(sql).get(...args) ?? null;
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const patchRow = (table, cols, id, patch) => {
    const keys = Object.keys(patch).filter((k) => k in cols && patch[k] !== undefined);
    if (!keys.length) return;
    db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${cols[k]} = ?`).join(', ')} WHERE id = ?`)
      .run(...keys.map((k) => patch[k] ?? null), id);
  };
  const insertCp = (hikeId, c) => ins(
    'INSERT INTO checkpoints (hike_id, seq, lat, lon, route_distance_m, source, osm_node_id, technique_label, post, post_instellingen) VALUES (?,?,?,?,?,?,?,?,?,?)',
    hikeId, c.seq, c.lat, c.lon, c.routeDistanceM ?? null, c.source ?? null, c.osmNodeId ?? null, c.techniqueLabel ?? null,
    c.post ? 1 : 0, c.postInstellingen ? JSON.stringify(c.postInstellingen) : null); // Ronde 6 Taak 3: hike kopiëren neemt posten mee

  const repo = {
    transaction: (fn) => tx(fn),
    // hikes
    createHike({ name, date = null, settings = {}, createdAt = Date.now() }) {
      return ins('INSERT INTO hikes (name, date, status, settings_json, created_at) VALUES (?,?,?,?,?)',
        name, date, 'concept', JSON.stringify({ ...DEFAULT_SETTINGS, ...settings }), createdAt);
    },
    getHike: (id) => hikeRow(one('SELECT * FROM hikes WHERE id = ?', id)),
    // Ronde 5 Taak 2: geheime QR-sleutel per hike (niet in hikeRow, zodat hij nooit in een hike-antwoord meegaat).
    qrSleutel: (id) => one('SELECT qr_sleutel FROM hikes WHERE id = ?', id)?.qr_sleutel ?? null,
    setQrSleutel: (id, sleutel) => { db.prepare('UPDATE hikes SET qr_sleutel = ? WHERE id = ?').run(sleutel, id); },
    insertScan: (s) => ins(`INSERT INTO scans (hike_id, team_id, soort, resultaat, door, lat, lon, accuracy, afstand_m, melding, at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, s.hikeId, s.teamId ?? null, s.soort, s.resultaat, s.door ?? null, s.lat ?? null, s.lon ?? null,
      s.accuracy ?? null, s.afstandM ?? null, s.melding ?? null, s.at),
    getScan: (id) => { const r = one('SELECT * FROM scans WHERE id = ?', id); return r && scanRow(r); },
    listScans: (hikeId) => all(`SELECT s.*, t.name AS team_name FROM scans s LEFT JOIN teams t ON t.id = s.team_id
      WHERE s.hike_id = ? ORDER BY s.at DESC, s.id DESC`, hikeId).map(scanRow),
    setScanGezien: (id, at, door) => { db.prepare('UPDATE scans SET gezien_op = ?, gezien_door = ? WHERE id = ?').run(at, door, id); },
    /** Na ronde 3: afgeronde hikes met minstens één patrouillemeting met accuracy, nieuwste eerst. */
    recentFinishedWithAccuracy: (limit) => all(`SELECT id, name, date, finished_at AS finishedAt FROM hikes h WHERE status = 'finished'
      AND EXISTS (SELECT 1 FROM fixes f WHERE f.hike_id = h.id AND f.team_id IS NOT NULL AND f.accuracy IS NOT NULL)
      ORDER BY finished_at IS NULL, finished_at DESC, date DESC, id DESC LIMIT ?`, limit),
    /** Alleen de accuracy-getallen van patrouillefixes van één hike en het aantal patrouilles (geen team-id's). */
    patrolAccuracies: (hikeId) => ({
      values: db.prepare('SELECT accuracy FROM fixes WHERE hike_id = ? AND team_id IS NOT NULL AND accuracy IS NOT NULL')
        .all(hikeId).map((r) => r.accuracy),
      teams: one('SELECT COUNT(DISTINCT team_id) AS c FROM fixes WHERE hike_id = ? AND team_id IS NOT NULL AND accuracy IS NOT NULL', hikeId).c }),
    listHikes: () => all('SELECT * FROM hikes ORDER BY created_at DESC, id DESC').map(hikeRow),
    /** patch: {name?, date?, routeLengthM?, settings? (merged over current)} */
    updateHike(id, patch) {
      tx(() => {
        patchRow('hikes', HIKE_COLS, id, patch);
        if (patch.settings) {
          const cur = repo.getHike(id);
          if (cur) {
            db.prepare('UPDATE hikes SET settings_json = ? WHERE id = ?')
              .run(JSON.stringify({ ...cur.settings, ...patch.settings }), id);
          }
        }
      });
    },
    getActiveHike: () => hikeRow(one("SELECT * FROM hikes WHERE status = 'active' ORDER BY id LIMIT 1")),
    /** finished sets finished_at = at; any other status clears it. */
    setHikeStatus(id, status, at = Date.now()) {
      db.prepare('UPDATE hikes SET status = ?, finished_at = ? WHERE id = ?')
        .run(status, status === 'finished' ? at : null, id);
    },
    deleteHike: (id) => { db.prepare('DELETE FROM hikes WHERE id = ?').run(id); },
    setRoute(id, points, lengthM) {
      db.prepare('UPDATE hikes SET route_json = ?, route_length_m = ? WHERE id = ?')
        .run(points == null ? null : JSON.stringify(points), lengthM ?? null, id);
    },

    // checkpoints
    replaceCheckpoints(hikeId, cps) {
      tx(() => {
        db.prepare('DELETE FROM checkpoints WHERE hike_id = ?').run(hikeId);
        for (const c of cps) insertCp(hikeId, c);
      });
    },
    listCheckpoints: (hikeId) => all('SELECT * FROM checkpoints WHERE hike_id = ? ORDER BY seq, id', hikeId).map(cpRow),
    getCheckpoint: (id) => cpRow(one('SELECT * FROM checkpoints WHERE id = ?', id)),
    addCheckpoint: (hikeId, cp) => insertCp(hikeId, cp),
    updateCheckpoint: (id, patch) => patchRow('checkpoints', CP_COLS, id, patch),
    deleteCheckpoint: (id) => { db.prepare('DELETE FROM checkpoints WHERE id = ?').run(id); },
    // Ronde 6 Taak 3: post zetten (instellingen null = ongewijzigd laten).
    setCheckpointPost: (id, post, instellingen) => {
      db.prepare('UPDATE checkpoints SET post = ?, post_instellingen = COALESCE(?, post_instellingen) WHERE id = ?')
        .run(post ? 1 : 0, instellingen == null ? null : JSON.stringify(instellingen), id);
    },
    insertPostBezoek: ({ hikeId, teamId, checkpointId, soort, reden = null, at, by = null }) =>
      ins('INSERT INTO post_bezoeken (hike_id, team_id, checkpoint_id, soort, reden, at, by) VALUES (?,?,?,?,?,?,?)',
        hikeId, teamId, checkpointId, soort, reden, at, by),
    listPostBezoeken: (hikeId) => all('SELECT * FROM post_bezoeken WHERE hike_id = ? ORDER BY at, id', hikeId).map(postBezoekRow),

    // teams
    createTeam: ({ hikeId, name, color, code }) =>
      ins('INSERT INTO teams (hike_id, name, color, code) VALUES (?,?,?,?)', hikeId, name, color, code),
    getTeam: (id) => teamRow(one('SELECT * FROM teams WHERE id = ?', id)),
    listTeams: (hikeId) => all('SELECT * FROM teams WHERE hike_id = ? ORDER BY id', hikeId).map(teamRow),
    // Ronde 2 Taak 9: alleen aangezette teams (live, uitslag, export, meldingen, klassement, alle-knoppen, archief).
    actieveTeams: (hikeId) => all('SELECT * FROM teams WHERE hike_id = ? AND disabled_at IS NULL ORDER BY id', hikeId).map(teamRow),
    claimTeam: (id, at) => { db.prepare('UPDATE teams SET claimed_at = ? WHERE id = ? AND claimed_at IS NULL').run(at, id); },
    setTeamDisabled: (id, at) => { db.prepare('UPDATE teams SET disabled_at = ? WHERE id = ?').run(at, id); },
    disableUnclaimed: (hikeId, at) => num(db.prepare(
      'UPDATE teams SET disabled_at = ? WHERE hike_id = ? AND claimed_at IS NULL AND disabled_at IS NULL').run(at, hikeId).changes),
    getTeamByCode: (code) => teamRow(one('SELECT * FROM teams WHERE code = ?', code)),
    updateTeam: (id, patch) => patchRow('teams', TEAM_COLS, id, patch),
    // Ronde 2 Taak 13: berichten aan dit team gaan mee weg (een hergebruikt team-id mag ze niet zien).
    deleteTeam: (id) => {
      db.prepare("DELETE FROM messages WHERE aan_soort = 'patrouille' AND aan_id = ?").run(id);
      db.prepare('DELETE FROM teams WHERE id = ?').run(id);
    },

    // fixes
    insertFixes(rows) {
      const st = db.prepare(
        'INSERT INTO fixes (hike_id, team_id, leiding_name, lat, lon, accuracy, ts, received_at) VALUES (?,?,?,?,?,?,?,?)');
      return tx(() => rows.map((f) => num(st.run(f.hikeId, f.teamId ?? null, f.leidingName ?? null,
        f.lat, f.lon, f.accuracy ?? null, f.ts, f.receivedAt ?? Date.now()).lastInsertRowid)));
    },
    listFixes({ hikeId, teamId, since } = {}) {
      // Ronde 2 Taak 16: met teamId "+hike_id" (geen index op hike_id), zodat SQLite de index (team_id, ts) kiest i.p.v.
      // alle fixes van de hike via (hike_id, ts) te doorlopen (100 teams × 2000 fixes: 90 ms → ~1 ms per team).
      const where = [teamId != null ? '+hike_id = ?' : 'hike_id = ?'];
      const args = [hikeId];
      if (teamId != null) { where.push('team_id = ?'); args.push(teamId); }
      if (since != null) { where.push('ts >= ?'); args.push(since); }
      return all(`SELECT * FROM fixes WHERE ${where.join(' AND ')} ORDER BY ts, id`, ...args).map(fixRow);
    },
    /** Eerste fix van een team met accuracy <= maxAcc. */
    firstGoodFix: (teamId, maxAcc) => fixRow(one(
      'SELECT * FROM fixes WHERE team_id = ? AND accuracy <= ? ORDER BY ts, id LIMIT 1', teamId, maxAcc)),
    /** Laatste fix van een team met accuracy <= maxAcc (optioneel vanaf ts since). */
    lastGoodFix: (teamId, maxAcc, since = -Infinity) => fixRow(one(
      'SELECT * FROM fixes WHERE team_id = ? AND accuracy <= ? AND ts >= ? ORDER BY ts DESC, id DESC LIMIT 1',
      teamId, maxAcc, since)),
    lastFix: (teamId) => fixRow(one('SELECT * FROM fixes WHERE team_id = ? ORDER BY ts DESC, id DESC LIMIT 1', teamId)),
    /** Ronde 2 Taak 16: goedkope sleutel voor de fixes van een team (aantal + laatste ts + hoogste id), via de team-index. */
    fixSleutel: (teamId) => { const r = one('SELECT COUNT(*) AS n, MAX(ts) AS ts, MAX(id) AS id FROM fixes WHERE team_id = ?', teamId); return `${r.n}:${r.ts}:${r.id}`; },

    /** Laatste fix per leidingnaam in een hike. */
    lastFixesByLeiding: (hikeId) => all(`SELECT f.* FROM fixes f WHERE f.hike_id = ? AND f.leiding_name IS NOT NULL
      AND f.id = (SELECT g.id FROM fixes g WHERE g.hike_id = f.hike_id AND g.leiding_name = f.leiding_name
        ORDER BY g.ts DESC, g.id DESC LIMIT 1) ORDER BY f.leiding_name`, hikeId).map(fixRow),

    // hits / overrides
    insertHit: ({ teamId, checkpointSeq, at, bron = null }) =>
      ins('INSERT INTO hits (team_id, checkpoint_seq, at, bron) VALUES (?,?,?,?)', teamId, checkpointSeq, at, bron),
    /** Ronde 5 Taak 6 (P10): alleen de hit die een voorstel toevoegde; live hits blijven altijd staan. */
    deleteVoorstelHit: (teamId, checkpointSeq) => {
      db.prepare("DELETE FROM hits WHERE team_id = ? AND checkpoint_seq = ? AND bron = 'voorstel'").run(teamId, checkpointSeq);
    },
    // Ronde 5 Taak 6: voorstellen, "zonder" en de run per hike.
    voorstelRun: (hikeId) => runRow(one('SELECT * FROM voorstel_run WHERE hike_id = ?', hikeId)),
    zetVoorstelRun: (hikeId, { status, gestartOp = null, klaarOp = null, ms = null, fout = null }) => {
      db.prepare(`INSERT INTO voorstel_run (hike_id, status, gestart_op, klaar_op, ms, fout) VALUES (?,?,?,?,?,?)
        ON CONFLICT(hike_id) DO UPDATE SET status = excluded.status, gestart_op = COALESCE(excluded.gestart_op, gestart_op),
          klaar_op = excluded.klaar_op, ms = excluded.ms, fout = excluded.fout`).run(hikeId, status, gestartOp, klaarOp, ms, fout);
    },
    deleteVoorstelRun: (hikeId) => { db.prepare('DELETE FROM voorstel_run WHERE hike_id = ?').run(hikeId); },
    voorstelRunsBezig: () => all("SELECT hike_id FROM voorstel_run WHERE status = 'bezig' ORDER BY hike_id").map((r) => num(r.hike_id)),
    wisVoorstellen: (hikeId) => {
      db.prepare('DELETE FROM voorstellen WHERE hike_id = ?').run(hikeId);
      db.prepare('DELETE FROM voorstel_zonder WHERE hike_id = ?').run(hikeId);
    },
    insertVoorstel: ({ hikeId, teamId, checkpointSeq, at, kans, afstandM = null, locaties = null, methode = 'm1' }) =>
      ins('INSERT INTO voorstellen (hike_id, team_id, checkpoint_seq, at, kans, afstand_m, locaties, methode) VALUES (?,?,?,?,?,?,?,?)',
        hikeId, teamId, checkpointSeq, at, kans, afstandM, locaties, methode),
    insertVoorstelZonder: ({ hikeId, teamId, checkpointSeq, reden, dichtstbijM = null }) => {
      db.prepare('INSERT INTO voorstel_zonder (hike_id, team_id, checkpoint_seq, reden, dichtstbij_m) VALUES (?,?,?,?,?)')
        .run(hikeId, teamId, checkpointSeq, reden, dichtstbijM);
    },
    listVoorstellen: (hikeId) => all('SELECT * FROM voorstellen WHERE hike_id = ? ORDER BY team_id, checkpoint_seq, id', hikeId).map(voorstelRow),
    listVoorstelZonder: (hikeId) => all('SELECT * FROM voorstel_zonder WHERE hike_id = ? ORDER BY team_id, checkpoint_seq', hikeId)
      .map((r) => ({ teamId: num(r.team_id), seq: r.checkpoint_seq, reden: r.reden, dichtstbijM: r.dichtstbij_m })),
    getVoorstel: (id) => voorstelRow(one('SELECT * FROM voorstellen WHERE id = ?', id)),
    zetVoorstelStatus: (id, status, door, at) => {
      db.prepare('UPDATE voorstellen SET status = ?, beslist_door = ?, beslist_op = ? WHERE id = ?').run(status, door ?? null, at, id);
    },
    listHits: (teamId) => all('SELECT * FROM hits WHERE team_id = ? ORDER BY at, id', teamId).map(hitRow),
    setOverride({ teamId, checkpointSeq, status, by = null, at }) {
      db.prepare(`INSERT INTO overrides (team_id, checkpoint_seq, status, by, at) VALUES (?,?,?,?,?)
        ON CONFLICT(team_id, checkpoint_seq) DO UPDATE SET status = excluded.status, by = excluded.by, at = excluded.at`)
        .run(teamId, checkpointSeq, status, by, at);
    },
    deleteOverride: (teamId, checkpointSeq) => {
      db.prepare('DELETE FROM overrides WHERE team_id = ? AND checkpoint_seq = ?').run(teamId, checkpointSeq);
    },
    listOverrides: (teamId) =>
      all('SELECT * FROM overrides WHERE team_id = ? ORDER BY checkpoint_seq', teamId).map(ovRow),

    // clock / corrections
    insertClockEvent: ({ teamId, type, at, by = null }) =>
      ins('INSERT INTO clock_events (team_id, type, at, by) VALUES (?,?,?,?)', teamId, type, at, by),
    listClockEvents: (teamId) =>
      all('SELECT * FROM clock_events WHERE team_id = ? ORDER BY at, id', teamId).map(clockRow),
    insertCorrection: ({ teamId, deltaMs, reason = null, by = null, at }) =>
      ins('INSERT INTO corrections (team_id, delta_ms, reason, by, at) VALUES (?,?,?,?,?)', teamId, deltaMs, reason, by, at),
    getCorrection: (id) => { const r = one('SELECT * FROM corrections WHERE id = ?', id); return r ? corrRow(r) : null; },
    deleteCorrection: (id) => { db.prepare('DELETE FROM corrections WHERE id = ?').run(id); },
    listCorrections: (teamId) =>
      all('SELECT * FROM corrections WHERE team_id = ? ORDER BY at, id', teamId).map(corrRow),

    // Ronde 2 Taak 11: power-up-aankopen (uniek per team + Idempotency-Key).
    getPowerupPurchase: (teamId, key) => {
      const r = one('SELECT * FROM powerup_purchases WHERE team_id = ? AND idem_key = ?', teamId, key);
      return r && { id: r.id, teamId: r.team_id, soort: r.soort, strafMin: r.straf_min, antwoord: parse(r.antwoord_json), at: r.at };
    },
    lastPowerupAt: (teamId, soort) => one('SELECT MAX(at) AS at FROM powerup_purchases WHERE team_id = ? AND soort = ?', teamId, soort)?.at ?? null,
    // Ronde 2 Taak 12: aankopen van één team voor de leiding (zonder antwoord).
    listPowerupPurchases: (teamId) => all('SELECT soort, straf_min, at FROM powerup_purchases WHERE team_id = ? ORDER BY at, id', teamId)
      .map((r) => ({ soort: r.soort, strafMin: r.straf_min, at: r.at })),
    insertPowerupPurchase: ({ teamId, soort, key, strafMin, antwoord, correctionId = null, at }) =>
      ins(`INSERT INTO powerup_purchases (team_id, soort, idem_key, straf_min, antwoord_json, correction_id, at)
        VALUES (?,?,?,?,?,?,?)`, teamId, soort, key, strafMin, JSON.stringify(antwoord), correctionId, at),

    // alerts
    insertAlert: ({ teamId, refAt, n, createdAt, kind = 'no_checkpoint' }) =>
      ins('INSERT INTO alerts (team_id, ref_at, n, created_at, kind) VALUES (?,?,?,?,?)', teamId, refAt, n, createdAt, kind),
    listAlerts(hikeId, { open } = {}) {
      const openSql = open ? 'AND a.dismissed_at IS NULL' : '';
      return all(`SELECT a.* FROM alerts a JOIN teams t ON t.id = a.team_id
        WHERE t.hike_id = ? AND t.disabled_at IS NULL ${openSql} ORDER BY a.created_at, a.id`, hikeId).map(alertRow);
    },
    getAlert: (id) => { const r = one('SELECT * FROM alerts WHERE id = ?', id); return r && alertRow(r); },
    maxAlertN: (teamId, refAt, kind = 'no_checkpoint') =>
      one('SELECT MAX(n) AS m FROM alerts WHERE team_id = ? AND ref_at = ? AND kind = ?', teamId, refAt, kind)?.m ?? 0,
    dismissAlert(id, by, at) {
      db.prepare('UPDATE alerts SET dismissed_at = ?, dismissed_by = ? WHERE id = ?').run(at, by ?? null, id);
    },

    // contacts (Uitbreiding Taak 8): zelfde persoon (zelfde telefoon) per team/leidingnaam werkt bij i.p.v. dubbel.
    upsertContact({ hikeId = null, teamId = null, leidingName = null, name, phone, at = Date.now() }) {
      const existing = teamId != null
        ? one('SELECT id FROM contacts WHERE team_id = ? AND phone = ?', teamId, phone)
        : one('SELECT id FROM contacts WHERE team_id IS NULL AND leiding_name = ? AND phone = ?', leidingName, phone);
      if (existing) {
        db.prepare('UPDATE contacts SET person_name = ?, hike_id = ?, updated_at = ? WHERE id = ?').run(name, hikeId, at, existing.id);
        return num(existing.id);
      }
      return ins(`INSERT INTO contacts (hike_id, team_id, leiding_name, person_name, phone, updated_at)
        VALUES (?,?,?,?,?,?)`, hikeId, teamId, teamId != null ? null : leidingName, name, phone, at);
    },
    // Ronde 4 Taak 4: nauwkeurigheidskaart (nk_cel, nk_hike).
    nkIsVerwerkt: (hikeId) => !!one('SELECT 1 AS x FROM nk_hike WHERE hike_id = ?', hikeId),
    nkMarkeerVerwerkt: (hikeId, at) => { db.prepare('INSERT INTO nk_hike (hike_id, verwerkt_op) VALUES (?, ?)').run(hikeId, at); },
    /** Fixronde 1: verwerkte hike krijgt een uniek negatief id (id vrij voor een nieuwe hike, telling blijft gelijk). */
    nkHernummer: (hikeId) => {
      db.prepare('UPDATE nk_hike SET hike_id = (SELECT MIN(MIN(hike_id), 0) - 1 FROM nk_hike) WHERE hike_id = ?').run(hikeId);
    },
    nkAantalHikes: () => one('SELECT COUNT(*) AS c FROM nk_hike').c,
    /** Afgeronde hikes die nog niet in de kaart zitten (inhalen). */
    nkNietVerwerkt: () => all(`SELECT id FROM hikes WHERE status = 'finished'
      AND id NOT IN (SELECT hike_id FROM nk_hike) ORDER BY id`).map((r) => r.id),
    nkCel: (sleutel) => nkRow(one('SELECT * FROM nk_cel WHERE sleutel = ?', sleutel)),
    nkCellen: () => all('SELECT * FROM nk_cel').map(nkRow),
    nkZetCel: (c) => {
      db.prepare(`INSERT INTO nk_cel (sleutel, lat, lon, n, bijdragen, gemeld_json, gemeten_json) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(sleutel) DO UPDATE SET n = excluded.n, bijdragen = excluded.bijdragen,
          gemeld_json = excluded.gemeld_json, gemeten_json = excluded.gemeten_json`)
        .run(c.sleutel, c.lat, c.lon, c.n, c.bijdragen, JSON.stringify(c.gemeld), JSON.stringify(c.gemeten));
    },
    // hike_graph (Uitbreiding Taak 10b)
    getHikeGraph: (hikeId) => {
      const r = one('SELECT json, bbox_json, fetched_at FROM hike_graph WHERE hike_id = ?', hikeId);
      return r ? { json: r.json, bboxJson: r.bbox_json, fetchedAt: r.fetched_at } : null;
    },
    setHikeGraph: (hikeId, json, bboxJson, at) => {
      db.prepare(`INSERT INTO hike_graph (hike_id, json, bbox_json, fetched_at) VALUES (?,?,?,?)
        ON CONFLICT(hike_id) DO UPDATE SET json = excluded.json, bbox_json = excluded.bbox_json, fetched_at = excluded.fetched_at`)
        .run(hikeId, json, bboxJson, at);
    },
    // osm_cache (Ronde 2 Taak 1)
    getOsmCache: (bbox) => one('SELECT json FROM osm_cache WHERE bbox = ?', bbox)?.json ?? null,
    setOsmCache: (bbox, json, at) => {
      db.prepare(`INSERT INTO osm_cache (bbox, opgehaald_op, json) VALUES (?,?,?)
        ON CONFLICT(bbox) DO UPDATE SET opgehaald_op = excluded.opgehaald_op, json = excluded.json`).run(bbox, at, json);
    },
    getContact: (id) => { const r = one('SELECT person_name, phone FROM contacts WHERE id = ?', id); return r ? { name: r.person_name, phone: r.phone } : null; },
    contactsForTeam: (teamId) => all('SELECT * FROM contacts WHERE team_id = ? ORDER BY updated_at DESC, id DESC', teamId)
      .map((r) => ({ name: r.person_name, phone: r.phone, updatedAt: r.updated_at })),
    contactForLeiding(name) {
      const r = one(`SELECT person_name, phone FROM contacts WHERE team_id IS NULL AND leiding_name = ?
        ORDER BY updated_at DESC, id DESC LIMIT 1`, name);
      return r ? { name: r.person_name, phone: r.phone } : null;
    },

    // Ronde 2 Taak 13: chat. Leidingcontacten die bij deze hike horen of nog geen hike hebben (zelfde set als Taak 8 wist).
    leidingContacten: (hikeId) => all(`SELECT id, person_name FROM contacts WHERE team_id IS NULL AND (hike_id = ? OR hike_id IS NULL)
      ORDER BY person_name COLLATE NOCASE, id`, hikeId).map((r) => ({ id: num(r.id), naam: r.person_name })),
    /** Leidingcontact van dit token: id = claim `cid` én zelfde leidingnaam (contact-id's worden na wissen hergebruikt). */
    leidingContactVoor: (user) => {
      if (user?.role !== 'leiding' || user.cid == null) return null;
      const r = one('SELECT id, hike_id, person_name FROM contacts WHERE id = ? AND team_id IS NULL AND leiding_name = ?', user.cid, user.name ?? '');
      return r ? { id: num(r.id), hikeId: r.hike_id == null ? null : num(r.hike_id), naam: r.person_name } : null;
    },
    /** Contact van een teamtoken: alleen als het nog bij dat team hoort. */
    teamContactVoor: (user) => {
      const r = user?.cid != null ? one('SELECT person_name, phone FROM contacts WHERE id = ? AND team_id = ?', user.cid, user.teamId ?? -1) : null;
      return r ? { name: r.person_name, phone: r.phone } : null;
    },
    insertMessage: ({ hikeId, vanNaam, vanContactId, aanSoort, aanId, aanNaam, tekst, at }) =>
      ins(`INSERT INTO messages (hike_id, van_naam, van_contact_id, aan_soort, aan_id, aan_naam, tekst, at) VALUES (?,?,?,?,?,?,?,?)`,
        hikeId, vanNaam, vanContactId ?? null, aanSoort, aanId ?? null, aanNaam ?? null, tekst, at),
    getMessage: (id) => messageRow(one('SELECT * FROM messages WHERE id = ?', id)),
    /** Voor leiding: aan alle leiding, iedereen, aan mij (contact), of door mij gestuurd (contact, anders naam). */
    messagesVoorLeiding: (hikeId, { contactId = null, naam }) => all(`SELECT * FROM messages WHERE hike_id = ? AND (
        aan_soort IN ('alle-leiding', 'iedereen')
        OR (aan_soort = 'leiding' AND aan_id = ?)
        OR (? IS NOT NULL AND van_contact_id = ?)
        OR (? IS NULL AND van_contact_id IS NULL AND van_naam = ?))
      ORDER BY at, id`, hikeId, contactId, contactId, contactId, contactId, naam).map(messageRow),
    /** Voor een patrouille: alleen aan dit team, alle patrouilles of iedereen. */
    messagesVoorTeam: (hikeId, teamId) => all(`SELECT * FROM messages WHERE hike_id = ? AND (
        aan_soort IN ('alle-patrouilles', 'iedereen') OR (aan_soort = 'patrouille' AND aan_id = ?))
      ORDER BY at, id`, hikeId, teamId).map(messageRow),

    // Ronde 2 Taak 8: persoonsgegevens van een hike wissen (bij afronden).
    wisPersoonsgegevens: (hikeId, opts) => wisPersoonsgegevens(db, hikeId, opts),

    // action log
    log: (hikeId, actor, action, detail = null, at = Date.now()) =>
      ins('INSERT INTO action_log (hike_id, actor, action, detail_json, at) VALUES (?,?,?,?,?)',
        hikeId, actor ?? null, action, detail == null ? null : JSON.stringify(detail), at),
    listLog: (hikeId) => all('SELECT * FROM action_log WHERE hike_id = ? ORDER BY at, id', hikeId).map(logRow),
  };
  return repo;
}
