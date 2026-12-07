// Ronde 6 Taak 3: additieve migratie voor posten (checkpoints.post, post_instellingen, tabel post_bezoeken).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { migrate, openDb } from '../server/db/index.js';
import { createRepo } from '../server/db/repo.js';

const SCHEMA = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8');

test('oude database krijgt de postkolommen; bestaande checkpoints zijn geen post', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA); // basisschema zonder migraties = oude database
  db.prepare("INSERT INTO hikes (id, name, status, settings_json, created_at) VALUES (1, 'Oud', 'finished', '{}', 1)").run();
  db.prepare('INSERT INTO checkpoints (hike_id, seq, lat, lon) VALUES (1, 0, 52.2, 4.9)').run();
  assert.doesNotThrow(() => migrate(db));
  assert.doesNotThrow(() => migrate(db), 'idempotent');
  const kol = db.prepare('PRAGMA table_info(checkpoints)').all().map((c) => c.name);
  assert.ok(kol.includes('post') && kol.includes('post_instellingen'));
  const cp = createRepo(db).listCheckpoints(1)[0];
  assert.equal(cp.post, false); assert.equal(cp.postInstellingen, null);
  const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'post_bezoeken'").all().map((r) => r.sql).join();
  assert.match(idx, /hike_id\s*,\s*checkpoint_id/);
});

test('post_bezoeken: invoegen en lijst; soort alleen aan/af', () => {
  const db = openDb(':memory:');
  const repo = createRepo(db);
  const h = repo.createHike({ name: 'H' });
  const cp = repo.addCheckpoint(h, { seq: 0, lat: 52, lon: 4.9 });
  const t = repo.createTeam ? null : null; void t;
  db.prepare("INSERT INTO teams (id, hike_id, name, color, code) VALUES (5, ?, 'T', 'rood', 'ABCDEF')").run(h);
  repo.insertPostBezoek({ hikeId: h, teamId: 5, checkpointId: cp, soort: 'aan', reden: 'gps', at: 10, by: null });
  assert.deepEqual(repo.listPostBezoeken(h).map((b) => [b.teamId, b.checkpointId, b.soort, b.reden, b.at]), [[5, cp, 'aan', 'gps', 10]]);
  assert.throws(() => repo.insertPostBezoek({ hikeId: h, teamId: 5, checkpointId: cp, soort: 'x', at: 11 }));
});
