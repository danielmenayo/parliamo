-- Esquema D1 de Parliamo!. Fechas en UTC (ISO 8601). Ningún secreto en claro: solo hashes de tokens.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,              -- SHA-256 del token de emparejamiento (alta entropía)
  settings_json TEXT NOT NULL DEFAULT '{}',
  settings_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,           -- SHA-256 del token de sesión
  user_id TEXT NOT NULL REFERENCES users(id),
  label TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE ops (                        -- registro de operaciones aceptadas (deduplicación + cambios)
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  op_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX ops_user_seq ON ops(user_id, seq);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  curriculum_day INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  assigned_date TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX tasks_user_status ON tasks(user_id, status, assigned_date);
CREATE TABLE attempts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, task_id TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX attempts_user ON attempts(user_id);
CREATE TABLE reviews (item_id TEXT NOT NULL, user_id TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, item_id));
CREATE TABLE saved_words (id TEXT NOT NULL, user_id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,                   -- SHA-256 del endpoint (el endpoint no se registra en logs)
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX subs_user ON subscriptions(user_id, active);
CREATE TABLE notification_log (
  key TEXT PRIMARY KEY,                  -- usuario|fecha local|franja
  user_id TEXT NOT NULL,
  status TEXT NOT NULL,                  -- reserved | sent | failed
  attempts INTEGER NOT NULL DEFAULT 1,
  sent_at TEXT NOT NULL
);
CREATE TABLE auth_failures (ip_hash TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX auth_failures_ip ON auth_failures(ip_hash, at);
