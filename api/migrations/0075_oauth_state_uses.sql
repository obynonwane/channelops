-- UP
-- Each OAuth state may complete one connection. A callback records the state it used; a second callback with the same
-- state finds the row and is refused. Rows older than the state's lifetime are removed as new ones are written.
CREATE TABLE oauth_state_uses (
  state_hash TEXT PRIMARY KEY,
  used_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- DOWN
DROP TABLE IF EXISTS oauth_state_uses;
