CREATE TABLE IF NOT EXISTS hikes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  date TEXT,
  status TEXT NOT NULL DEFAULT 'concept' CHECK (status IN ('concept','active','finished')),
  settings_json TEXT NOT NULL,
  route_json TEXT,
  route_length_m REAL,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE TABLE IF NOT EXISTS checkpoints (
  id INTEGER PRIMARY KEY,
  hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  route_distance_m REAL,
  source TEXT,
  osm_node_id INTEGER
);
CREATE INDEX IF NOT EXISTS checkpoints_hike ON checkpoints(hike_id, seq);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('rood','geel','blauw','groen','oranje','paars','geen')),
  code TEXT NOT NULL UNIQUE
);
-- Ronde 2 Taak 14: kleur uniek per hike, behalve 'geen' (wedstrijdmodus, vele teams zonder kleur).
CREATE UNIQUE INDEX IF NOT EXISTS teams_hike_kleur ON teams(hike_id, color) WHERE color <> 'geen';
CREATE TABLE IF NOT EXISTS fixes (
  id INTEGER PRIMARY KEY,
  hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  leiding_name TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  accuracy REAL,
  ts INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS fixes_team_ts ON fixes(team_id, ts);
CREATE INDEX IF NOT EXISTS fixes_hike_ts ON fixes(hike_id, ts);
CREATE TABLE IF NOT EXISTS hits (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  checkpoint_seq INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS overrides (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  checkpoint_seq INTEGER NOT NULL,
  status TEXT NOT NULL,
  by TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (team_id, checkpoint_seq)
);
CREATE TABLE IF NOT EXISTS clock_events (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  at INTEGER NOT NULL,
  by TEXT
);
CREATE TABLE IF NOT EXISTS corrections (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  delta_ms INTEGER NOT NULL,
  reason TEXT,
  by TEXT,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  ref_at INTEGER NOT NULL,
  n INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  dismissed_at INTEGER,
  dismissed_by TEXT
);
CREATE TABLE IF NOT EXISTS action_log (
  id INTEGER PRIMARY KEY,
  hike_id INTEGER NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
  actor TEXT,
  action TEXT NOT NULL,
  detail_json TEXT,
  at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_hike ON hikes(status) WHERE status = 'active';
