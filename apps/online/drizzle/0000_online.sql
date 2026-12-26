CREATE TABLE ys_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  refs TEXT NOT NULL,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ys_people (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  profile TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1,
  secret TEXT,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ys_sessions (
  digest TEXT PRIMARY KEY,
  person TEXT NOT NULL,
  version INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX ys_session_expiration ON ys_sessions(expires);
--> statement-breakpoint
CREATE TABLE ys_setup (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  digest TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ys_throttle (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  until_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ys_history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  who TEXT NOT NULL,
  at_ms INTEGER NOT NULL,
  event TEXT NOT NULL,
  details TEXT NOT NULL,
  old_ref TEXT,
  new_ref TEXT
);
--> statement-breakpoint
CREATE INDEX ys_history_time ON ys_history(at_ms);

