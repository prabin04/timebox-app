// Tables the app needs. Every statement is CREATE ... IF NOT EXISTS, so running them
// on a database that already has the tables does nothing. The same schema is in
// migrations/0001_init.sql for reference.
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS login_tokens (
  token      TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS projects (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'task',      
  title       TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'todo',      
  created_at  INTEGER NOT NULL,
  due         TEXT NOT NULL DEFAULT '',          
  repeat      TEXT NOT NULL DEFAULT '',          
  planned_for TEXT NOT NULL DEFAULT '',          
  important   INTEGER NOT NULL DEFAULT 0,
  time        TEXT NOT NULL DEFAULT '',          
  last_done   TEXT NOT NULL DEFAULT '',          
  spawned     INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER
)`,
  `CREATE INDEX IF NOT EXISTS items_project ON items(project_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  item_id    TEXT REFERENCES items(id) ON DELETE SET NULL,
  started_at INTEGER NOT NULL,                   
  seconds    INTEGER NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS sessions_project ON sessions(project_id)`,
];
