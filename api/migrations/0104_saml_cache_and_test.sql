-- UP
-- Short-lived keys the SAML sign-in needs to be shared across api processes: the id of each sign-in request ChannelOps
-- made (used once) and the id of each assertion already accepted (so it cannot be presented again). Expired rows are
-- removed as new ones are written.
CREATE TABLE saml_cache (
  key        TEXT PRIMARY KEY,
  org_id     UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  value      TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX saml_cache_expires_at_idx ON saml_cache (expires_at);

ALTER TABLE sso_configs ADD COLUMN sso_tested_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE sso_configs DROP COLUMN IF EXISTS sso_tested_at;
DROP TABLE IF EXISTS saml_cache;
