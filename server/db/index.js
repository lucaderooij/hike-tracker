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
];

/** Brengt een (bestaande) database idempotent op het actuele schema. */
export function migrate(db) {
  db.exec('BEGIN');
  try {
    for (const step of MIGRATIONS) step(db);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}
