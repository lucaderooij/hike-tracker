// Ronde 2 Taak 14 (K1): eenmalige herbouw van `teams` voor oranje, paars en 'geen', op kopie-achtige data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, migrate, migrateAdditief, herbouwTeams } from '../server/db/index.js';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const SCHEMA = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Het schema zoals het in productie stond: oude kleur-CHECK en UNIQUE (hike_id, color) in de tabel.
const OUD = SCHEMA
  .replace("CHECK (color IN ('rood','geel','blauw','groen','oranje','paars','geen'))", "CHECK (color IN ('rood','geel','blauw','groen'))")
  .replace('code TEXT NOT NULL UNIQUE\n);', 'code TEXT NOT NULL UNIQUE,\n  UNIQUE (hike_id, color)\n);')
  .replace(/^-- Ronde 2 Taak 14.*\n^CREATE UNIQUE INDEX IF NOT EXISTS teams_hike_kleur.*\n/m, '');

const VERWIJZEND = ['fixes', 'hits', 'overrides', 'clock_events', 'corrections', 'alerts', 'contacts', 'powerup_purchases'];

function bouwOudeDb(file) {
  assert.ok(OUD.includes("IN ('rood','geel','blauw','groen'))") && OUD.includes('UNIQUE (hike_id, color)') && !OUD.includes('teams_hike_kleur'));
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(OUD);
  migrateAdditief(db); // claimed_at, disabled_at, contacts, messages, powerup_purchases: zoals productie na Taak 13
  assert.ok(!db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql.includes('oranje'));
  const t0 = 1_764_900_000_000;
  const ins = (sql, ...a) => Number(db.prepare(sql).run(...a).lastInsertRowid);
  const teamIds = [];
  for (let h = 1; h <= 3; h++) {
    const status = h === 3 ? 'active' : 'finished';
    ins('INSERT INTO hikes (id, name, date, status, settings_json, created_at) VALUES (?, ?, ?, ?, ?, ?)', h, `Hike ${h}`, '2026-12-0' + h, status, '{}', t0);
    ins('INSERT INTO checkpoints (hike_id, seq, lat, lon) VALUES (?, 0, 52.2, 4.9)', h);
    ['rood', 'geel', 'blauw', 'groen'].forEach((color, i) => {
      // id's met gaten, zodat "zelfde id" echt iets toetst.
      const id = ins('INSERT INTO teams (id, hike_id, name, color, code, claimed_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        h * 10 + i * 3, h, `Team ${h}${color}`, color, `C${h}${i}XYZ`, i === 3 ? null : t0 + i, i === 3 && h === 3 ? t0 + 99 : null);
      teamIds.push(id);
      for (let k = 0; k < 3; k++) ins('INSERT INTO fixes (hike_id, team_id, lat, lon, accuracy, ts, received_at) VALUES (?, ?, 52.2, 4.9, 5, ?, ?)', h, id, t0 + k, t0 + k);
      ins('INSERT INTO hits (team_id, checkpoint_seq, at) VALUES (?, 0, ?)', id, t0);
      ins("INSERT INTO overrides (team_id, checkpoint_seq, status, by, at) VALUES (?, 0, 'hit', 'Anna', ?)", id, t0);
      ins("INSERT INTO clock_events (team_id, type, at, by) VALUES (?, 'start', ?, 'Anna')", id, t0);
      ins("INSERT INTO corrections (team_id, delta_ms, reason, by, at) VALUES (?, 60000, 'x', 'Anna', ?)", id, t0);
      ins('INSERT INTO alerts (team_id, ref_at, n, created_at) VALUES (?, ?, 1, ?)', id, t0, t0);
      // Afgeronde hikes hebben in productie geen contacten meer (F19); alleen de actieve hike.
      if (h === 3) ins("INSERT INTO contacts (hike_id, team_id, person_name, phone, updated_at) VALUES (?, ?, 'Piet', '0612345678', ?)", h, id, t0);
      ins("INSERT INTO powerup_purchases (team_id, soort, idem_key, straf_min, antwoord_json, at) VALUES (?, 'zitIkGoed', ?, 5, '{}', ?)", id, `k${id}`, t0);
    });
  }
  // Leidingcontact (team_id NULL) en chatbericht van de actieve hike blijven ook staan.
  ins("INSERT INTO contacts (hike_id, team_id, leiding_name, person_name, phone, updated_at) VALUES (3, NULL, 'Anna', 'Anna', '0611111111', ?)", t0);
  ins("INSERT INTO messages (hike_id, van_naam, aan_soort, tekst, at) VALUES (3, 'Anna', 'iedereen', 'Hoi', ?)", t0);
  return { db, teamIds };
}

const snapshot = (db) => ({
  teams: db.prepare('SELECT * FROM teams ORDER BY id').all().map((r) => ({ ...r })),
  ...Object.fromEntries([...VERWIJZEND, 'messages'].map((t) => [t,
    db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map((r) => ({ ...r }))])),
});

test('herbouw teams (K1): alle teams en verwijzende rijen blijven, nieuwe kleuren kunnen, tweede keer doet niets', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ht-migrate-'));
  const file = join(dir, 'kopie.db');
  try {
    const { db: oud, teamIds } = bouwOudeDb(file);
    const voor = snapshot(oud);
    assert.equal(voor.teams.length, 12);
    for (const t of VERWIJZEND) assert.ok(voor[t].length >= (t === 'contacts' ? 4 : 12), t);
    // Oude CHECK weigert oranje.
    assert.throws(() => oud.prepare("INSERT INTO teams (hike_id, name, color, code) VALUES (3, 'O', 'oranje', 'ORANJE1')").run());
    oud.close();

    // Zoals een herstart van de server: openDb draait schema + migrate.
    const db = openDb(file);
    const na = snapshot(db);
    assert.deepEqual(na.teams, voor.teams); // id, hike_id, name, color, code, claimed_at, disabled_at exact gelijk
    for (const t of [...VERWIJZEND, 'messages']) {
      assert.deepEqual(na[t], voor[t], t);
    }
    assert.deepEqual(na.teams.map((t) => t.id), teamIds);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql;
    assert.ok(sql.includes("'oranje','paars','geen'") && !/UNIQUE\s*\(\s*hike_id/.test(sql), sql);
    assert.ok(!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'teams_new'").get());

    // Verwijzingen wijzen nog naar "teams" (niet naar een hernoemde tabel).
    for (const t of VERWIJZEND) {
      const fk = db.prepare(`PRAGMA foreign_key_list(${t})`).all().filter((f) => f.from === 'team_id');
      assert.equal(fk.length, 1, t); assert.equal(fk[0].table, 'teams', t);
    }

    // Nieuwe kleuren kunnen opgeslagen worden; kleur blijft uniek per hike behalve 'geen'.
    const ins = db.prepare('INSERT INTO teams (hike_id, name, color, code) VALUES (?, ?, ?, ?)');
    ins.run(3, 'Oranje', 'oranje', 'NIEUW01'); ins.run(3, 'Paars', 'paars', 'NIEUW02');
    ins.run(3, '101', 'geen', 'NIEUW03'); ins.run(3, '102', 'geen', 'NIEUW04');
    assert.throws(() => ins.run(3, 'Dubbel', 'oranje', 'NIEUW05'), /UNIQUE/);
    assert.throws(() => ins.run(3, 'Roze', 'roze', 'NIEUW06'), /CHECK/);
    db.prepare("DELETE FROM teams WHERE code LIKE 'NIEUW%'").run();

    // Tweede migratie doet niets.
    assert.equal(herbouwTeams(db), false);
    migrate(db);
    assert.deepEqual(snapshot(db), na);

    // Bestaande patrouillecode van de actieve hike logt nog in, en het token werkt.
    const config = loadConfig({ LEIDING_CODE: 'L', TOKEN_SECRET: 's' });
    const { httpServer, io } = createApp({ db, config, fetchOverpass: async () => ({}) });
    await new Promise((r) => httpServer.listen(0, r));
    try {
      const base = `http://localhost:${httpServer.address().port}`;
      const r = await fetch(`${base}/api/auth/team`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: 'C30XYZ', name: 'Piet', phone: '0612345678' }) });
      assert.equal(r.status, 200);
      const b = await r.json();
      assert.equal(b.team.id, 30); assert.equal(b.team.color, 'rood');
      const me = await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${b.token}` } });
      assert.equal(me.status, 200);
      // Uitgezette patrouille blijft uitgezet.
      const uit = await fetch(`${base}/api/auth/team`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: 'C33XYZ', name: 'Piet', phone: '0612345678' }) });
      assert.equal(uit.status, 403);
    } finally { io.close(); await new Promise((r) => httpServer.close(() => r())); }
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('nieuwe database krijgt direct het nieuwe schema; herbouw slaat over', () => {
  const db = openDb(':memory:');
  assert.equal(herbouwTeams(db), false);
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql;
  assert.ok(sql.includes("'oranje'") && sql.includes('claimed_at') && sql.includes('disabled_at'));
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'teams_hike_kleur'").get());
});

test('herbouw binnen een transactie weigert (foreign_keys = OFF werkt daar niet)', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(OUD); migrateAdditief(db);
  db.exec('BEGIN');
  assert.throws(() => herbouwTeams(db), /transactie/);
  db.exec('ROLLBACK');
});

test('rollbackpad: verschil in aantallen of nieuwe FK-schending → oorspronkelijke fout, alles ongewijzigd, foreign_keys weer aan', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ht-migrate-rb-'));
  try {
    const { db } = bouwOudeDb(join(dir, 'kopie.db'));
    const voor = snapshot(db);
    const sqlVoor = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql;
    assert.throws(() => herbouwTeams(db, { naKopie: (d) => d.exec('DELETE FROM teams WHERE id = 10') }), /aantal 12 → 11/);
    assert.throws(() => herbouwTeams(db, { naKopie: (d) => d.exec(
      'INSERT INTO fixes (hike_id, team_id, lat, lon, ts, received_at) VALUES (1, 9999, 52, 4, 1, 1)') }), /foreign_key_check meldt 1/);
    assert.deepEqual(snapshot(db), voor);
    assert.equal(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql, sqlVoor);
    assert.ok(!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'teams_new'").get());
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    // Daarna lukt de herbouw gewoon.
    assert.equal(herbouwTeams(db), true);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('bestaande FK-schending (los van de herbouw) blokkeert de start niet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ht-migrate-fk-'));
  try {
    const { db } = bouwOudeDb(join(dir, 'kopie.db'));
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('INSERT INTO hits (team_id, checkpoint_seq, at) VALUES (8888, 0, 1)');
    db.exec('PRAGMA foreign_keys = ON');
    const warn = console.warn; let gewaarschuwd = ''; console.warn = (m) => { gewaarschuwd += m; };
    try { assert.equal(herbouwTeams(db), true); } finally { console.warn = warn; }
    assert.match(gewaarschuwd, /1 bestaande foreign-key-schending/);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 1);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
