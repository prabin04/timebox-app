-- Timebox schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_tokens (
  token      TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'task',      -- 'task' | 'meeting'
  title       TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'todo',      -- 'todo' | 'doing' | 'done'
  created_at  INTEGER NOT NULL,
  due         TEXT NOT NULL DEFAULT '',          -- YYYY-MM-DD
  repeat      TEXT NOT NULL DEFAULT '',          -- '' | 'daily' | 'weekly' | 'monthly'
  planned_for TEXT NOT NULL DEFAULT '',          -- YYYY-MM-DD
  important   INTEGER NOT NULL DEFAULT 0,
  time        TEXT NOT NULL DEFAULT '',          -- HH:MM
  last_done   TEXT NOT NULL DEFAULT '',          -- routines only, YYYY-MM-DD
  spawned     INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER
);
CREATE INDEX IF NOT EXISTS items_project ON items(project_id);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  item_id    TEXT REFERENCES items(id) ON DELETE SET NULL,
  started_at INTEGER NOT NULL,                   -- ms since epoch
  seconds    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_project ON sessions(project_id);
