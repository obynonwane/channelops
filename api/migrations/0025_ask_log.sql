-- UP

CREATE TABLE ask_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  space_id   UUID REFERENCES spaces(id),
  user_id    UUID REFERENCES users(id),
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ask_log_org_idx ON ask_log (org_id, created_at DESC);
INSERT INTO schema_migrations (version, applied_by) VALUES ('0025_ask_log', 'migration');

-- DOWN

DROP INDEX IF EXISTS ask_log_org_idx;
DROP TABLE IF EXISTS ask_log;
DELETE FROM schema_migrations WHERE version = '0025_ask_log';
