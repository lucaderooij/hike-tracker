import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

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
