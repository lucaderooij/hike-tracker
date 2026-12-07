import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { wisPersoonsgegevensAfgerond } from './privacy.js';

const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Additieve schemawijzigingen (CLAUDE.md): schema.sql blijft het basisschema; nieuwe kolommen/tabellen komen hier.
// Elke stap moet idempotent zijn. Nieuwe stap = regel toevoegen aan MIGRATIONS.
const hasColumn = (db, table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
const addColumn = (table, col, def) => (db) => {
  if (!hasColumn(db, table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
};

const MIGRATIONS = [
  // Uitbreiding Taak 2: soort melding.
  addColumn('alerts', 'kind', "TEXT NOT NULL DEFAULT 'no_checkpoint'"),
  // Uitbreiding Taak 8: naam + telefoon van patrouilleleden en leiding (alleen zichtbaar voor leiding).
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY,
    hike_id INTEGER REFERENCES hikes(id) ON DELETE SET NULL,
    team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
    leiding_name TEXT,
    person_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS contacts_team ON contacts(team_id);
  CREATE INDEX IF NOT EXISTS contacts_leiding ON contacts(leiding_name);`),
  // Uitbreiding Taak 10b: loop-/fietsnetwerk per hike voor navigatie op de live kaart.
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS hike_graph (
    hike_id INTEGER PRIMARY KEY REFERENCES hikes(id) ON DELETE CASCADE,
    json TEXT NOT NULL,
    bbox_json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );`),
  // Uitbreiding Taak 12: naam van de routetechniek die op dit checkpoint eindigt (NULL = geen).
  addColumn('checkpoints', 'technique_label', 'TEXT NULL'),
  // Ronde 2 Taak 1: opgehaalde Overpass-data per gebied (route + 1500 m), gedeeld door kruispunten, wegennet en kopieën.
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS osm_cache (
    bbox TEXT PRIMARY KEY,
    opgehaald_op INTEGER NOT NULL,
    json TEXT NOT NULL
  );`),
  // Ronde 2 Taak 9 (F14, K6): geclaimd (eerste teamlogin) en uitgezet (bij activeren niet geclaimd).
  // Bestaande teams met fixes of contacten gelden als geclaimd (vroegste bekende moment). disabled_at wordt hier nooit gezet.
  (db) => {
    if (hasColumn(db, 'teams', 'claimed_at')) return;
    db.exec(`ALTER TABLE teams ADD COLUMN claimed_at INTEGER NULL`);
    db.exec(`UPDATE teams SET claimed_at = (SELECT MIN(x) FROM (
        SELECT MIN(ts) AS x FROM fixes WHERE fixes.team_id = teams.id
        UNION ALL SELECT MIN(updated_at) FROM contacts WHERE contacts.team_id = teams.id))
      WHERE EXISTS (SELECT 1 FROM fixes WHERE fixes.team_id = teams.id)
         OR EXISTS (SELECT 1 FROM contacts WHERE contacts.team_id = teams.id)`);
  },
  addColumn('teams', 'disabled_at', 'INTEGER NULL'),
  // Ronde 2 Taak 13 (F16, K8): chatberichten per hike. Staat vóór de wisstap hieronder, zodat die de tabel altijd vindt.
  // Afzender alleen als naam + contact-id (nooit een telefoonnummer); gewist bij archiveren (privacy.js).
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY,
    hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    van_naam TEXT NOT NULL,
    van_contact_id INTEGER NULL,
    aan_soort TEXT NOT NULL,
    aan_id INTEGER NULL,
    aan_naam TEXT NULL,
    tekst TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messages_hike ON messages(hike_id, at);`),
  // Ronde 2 Taak 8 (F19): contacten (en later chatberichten) van al afgeronde hikes wissen. Draait bij elke start; idempotent.
  wisPersoonsgegevensAfgerond,
  // Ronde 2 Taak 11 (F13, K7): gekochte power-ups; uniek per team + Idempotency-Key (dubbel tikken = één aankoop).
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS powerup_purchases (
    id INTEGER PRIMARY KEY,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    soort TEXT NOT NULL,
    idem_key TEXT NOT NULL,
    straf_min INTEGER NOT NULL,
    antwoord_json TEXT NOT NULL,
    correction_id INTEGER NULL,
    at INTEGER NOT NULL,
    UNIQUE (team_id, idem_key)
  );
  CREATE INDEX IF NOT EXISTS powerup_purchases_team ON powerup_purchases(team_id, soort, at);`),
  // Ronde 2 Taak 16 (100+ patrouilles): laatste fix per leiding zonder alle teamfixes van de hike te doorlopen (/live).
  (db) => db.exec('CREATE INDEX IF NOT EXISTS fixes_leiding_ts ON fixes(hike_id, leiding_name, ts) WHERE leiding_name IS NOT NULL'),
  // Ronde 4 Taak 4 (H5, M4–M6): nauwkeurigheidskaart. Per vak alleen opgetelde aantallen (geen tijden, team- of hike-id's).
  // nk_hike zonder foreign key: bijdragen blijven na verwijderen van een hike (M5) en een hike telt maar één keer.
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS nk_cel (
    sleutel TEXT PRIMARY KEY,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    n INTEGER NOT NULL,
    bijdragen INTEGER NOT NULL,
    gemeld_json TEXT NOT NULL,
    gemeten_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS nk_hike (
    hike_id INTEGER PRIMARY KEY,
    verwerkt_op INTEGER NOT NULL
  );`),
  // Ronde 5 Taak 2 (I2, P3): geheime QR-sleutel per hike en de scans (ook geweigerde, met resultaat en melding).
  addColumn('hikes', 'qr_sleutel', 'TEXT NULL'),
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS scans (
    id INTEGER PRIMARY KEY,
    hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
    soort TEXT NOT NULL,
    resultaat TEXT NOT NULL,
    door TEXT,
    lat REAL,
    lon REAL,
    accuracy REAL,
    afstand_m REAL,
    melding TEXT,
    gezien_op INTEGER,
    gezien_door TEXT,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS scans_hike ON scans(hike_id, at);`),
  // Ronde 5 Taak 5 (I6): risicoklasse per checkpoint en de redenen (JSON).
  addColumn('checkpoints', 'risico', 'TEXT NULL'),
  addColumn('checkpoints', 'risico_redenen', 'TEXT NULL'),
  // Ronde 5 Taak 6 (I10, P9–P11): voorstellen na de hike. hits.bron: null = live, 'voorstel', 'wegennet'.
  addColumn('hits', 'bron', 'TEXT NULL'),
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS voorstellen (
    id INTEGER PRIMARY KEY,
    hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    checkpoint_seq INTEGER NOT NULL,
    at INTEGER NOT NULL,
    kans REAL NOT NULL,
    afstand_m REAL,
    locaties INTEGER,
    methode TEXT NOT NULL DEFAULT 'm1',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','akkoord','geweigerd')),
    beslist_door TEXT,
    beslist_op INTEGER,
    UNIQUE (team_id, checkpoint_seq, methode)
  );
  CREATE INDEX IF NOT EXISTS voorstellen_hike ON voorstellen(hike_id, team_id, checkpoint_seq);
  CREATE TABLE IF NOT EXISTS voorstel_zonder (
    hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    checkpoint_seq INTEGER NOT NULL,
    reden TEXT NOT NULL,
    dichtstbij_m REAL,
    PRIMARY KEY (team_id, checkpoint_seq)
  );`),
  // voorstel_run zonder foreign key (zoals nk_hike); hikeService.remove ruimt de rij op. P11: bestaat de tabel nog niet,
  // dan krijgen alle al afgeronde hikes 'overgeslagen' (eenmalig: alleen als de tabel in deze stap wordt aangemaakt).
  (db) => {
    const bestond = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'voorstel_run'").get();
    db.exec(`CREATE TABLE IF NOT EXISTS voorstel_run (
      hike_id INTEGER PRIMARY KEY,
      status TEXT NOT NULL CHECK (status IN ('bezig','klaar','overgeslagen','fout')),
      gestart_op INTEGER,
      klaar_op INTEGER,
      ms INTEGER,
      fout TEXT
    );`);
    if (!bestond) db.exec("INSERT OR IGNORE INTO voorstel_run (hike_id, status) SELECT id, 'overgeslagen' FROM hikes WHERE status = 'finished'");
  },
  // Ronde 6 Taak 3 (J1–J4, J11, J15): checkpoint als post; instellingen als JSON; aan- en afmeldingen per post en patrouille.
  addColumn('checkpoints', 'post', 'INTEGER NOT NULL DEFAULT 0'),
  addColumn('checkpoints', 'post_instellingen', 'TEXT NULL'),
  (db) => db.exec(`CREATE TABLE IF NOT EXISTS post_bezoeken (
    id INTEGER PRIMARY KEY,
    hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    checkpoint_id INTEGER NOT NULL,
    soort TEXT NOT NULL CHECK (soort IN ('aan','af')),
    reden TEXT,
    at INTEGER NOT NULL,
    by TEXT
  );
  CREATE INDEX IF NOT EXISTS post_bezoeken_hike ON post_bezoeken(hike_id, checkpoint_id);`),
];

const NIEUWE_KLEUREN = "CHECK (color IN ('rood','geel','blauw','groen','oranje','paars','geen'))";

/**
 * Ronde 2 Taak 14 (K1): eenmalige herbouw van `teams` voor de nieuwe kleur-CHECK (oranje, paars, geen).
 * SQLite kan een CHECK-regel niet aanpassen; daarom de procedure "other kinds of table schema changes":
 * foreign_keys uit (buiten de transactie), nieuwe tabel, rijen 1-op-1 kopiëren (alle kolommen, zelfde id's),
 * UNIQUE (hike_id, color) → gedeeltelijke unieke index zonder 'geen', oude weg, nieuwe hernoemen, indexen/triggers terug, foreign_key_check leeg en aantallen gelijk, anders ROLLBACK.
 * Idempotent: staat 'oranje' al in de CHECK, dan gebeurt er niets.
 */
export function herbouwTeams(db, { naKopie } = {}) {
  const rij = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'teams'").get();
  if (!rij || rij.sql.includes("'oranje'")) return false;
  const oudeCheck = /CHECK\s*\(\s*color\s+IN\s*\([^)]*\)\s*\)/i;
  if (!oudeCheck.test(rij.sql)) throw new Error('herbouw teams: kleur-CHECK niet gevonden');
  // UNIQUE (hike_id, color) wordt een gedeeltelijke unieke index zonder 'geen' (wedstrijdmodus: vele teams zonder kleur).
  const nieuwSql = rij.sql.replace(oudeCheck, NIEUWE_KLEUREN).replace(/,\s*UNIQUE\s*\(\s*hike_id\s*,\s*color\s*\)/i, '').replace(/^CREATE TABLE\s+("?teams"?)/i, 'CREATE TABLE teams_new');
  const kolommen = db.prepare('PRAGMA table_info(teams)').all().map((c) => `"${c.name}"`).join(', ');
  const extra = db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name = 'teams' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
  const fkAan = db.prepare('PRAGMA foreign_keys').get().foreign_keys === 1;
  if (db.isTransaction) throw new Error('herbouw teams: mag niet binnen een transactie draaien');
  // Bestaande schendingen (los van deze herbouw) mogen de start niet blokkeren: alleen NIEUWE leiden tot ROLLBACK.
  const fkSleutel = (r) => `${r.table}|${r.rowid}|${r.parent}|${r.fkid}`;
  const fkVoor = new Set(db.prepare('PRAGMA foreign_key_check').all().map(fkSleutel));
  if (fkVoor.size) console.warn(`herbouw teams: ${fkVoor.size} bestaande foreign-key-schending(en), niet door de herbouw`);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN');
    try {
      const voor = db.prepare('SELECT COUNT(*) AS n FROM teams').get().n;
      db.exec(nieuwSql);
      db.exec(`INSERT INTO teams_new (${kolommen}) SELECT ${kolommen} FROM teams`);
      db.exec('DROP TABLE teams');
      db.exec('ALTER TABLE teams_new RENAME TO teams');
      for (const x of extra) db.exec(x.sql);
      db.exec("CREATE UNIQUE INDEX IF NOT EXISTS teams_hike_kleur ON teams(hike_id, color) WHERE color <> 'geen'");
      naKopie?.(db); // alleen voor tests (rollbackpad)
      const na = db.prepare('SELECT COUNT(*) AS n FROM teams').get().n;
      const fout = db.prepare('PRAGMA foreign_key_check').all().filter((r) => !fkVoor.has(fkSleutel(r)));
      if (na !== voor) throw new Error(`herbouw teams: aantal ${voor} → ${na}`);
      if (fout.length) throw new Error(`herbouw teams: foreign_key_check meldt ${fout.length} rijen`);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (r) { console.error('herbouw teams: ROLLBACK mislukt', r); }
      throw e; // altijd de oorspronkelijke fout
    }
  } finally {
    if (fkAan) db.exec('PRAGMA foreign_keys = ON');
  }
  return true;
}

/** Alleen de additieve stappen (één transactie). */
export function migrateAdditief(db) {
  db.exec('BEGIN');
  try {
    for (const step of MIGRATIONS) step(db);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** Brengt een (bestaande) database idempotent op het actuele schema. */
export function migrate(db) {
  migrateAdditief(db);
  herbouwTeams(db); // eigen transactie; foreign_keys moet daarvoor buiten een transactie uit
}

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}
