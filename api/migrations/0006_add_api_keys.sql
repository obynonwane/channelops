-- UP
CREATE TABLE api_keys (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  created_by  UUID NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  scopes      TEXT[] NOT NULL DEFAULT '{}',
  key_hash    TEXT NOT NULL UNIQUE,
  key_preview TEXT NOT NULL,
  last_used_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON api_keys(org_id);

-- DOWN
DROP TABLE IF EXISTS api_keys;
