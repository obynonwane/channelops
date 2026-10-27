-- UP

ALTER TABLE orgs ADD COLUMN mfa_required BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE orgs ADD COLUMN sso_only     BOOLEAN NOT NULL DEFAULT false;

-- SAML SP config — one row per org (Growth+)
CREATE TABLE sso_configs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider          TEXT NOT NULL DEFAULT 'saml',
  idp_entity_id     TEXT,
  idp_metadata_url  TEXT,
  idp_metadata_xml  TEXT,
  idp_sso_url       TEXT,
  idp_certificate   TEXT,
  sp_private_key    TEXT,   -- PEM — generated at config time, stored encrypted at rest
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

-- SCIM provisioning tokens — one or more per org (Scale+)
CREATE TABLE scim_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name         TEXT NOT NULL DEFAULT 'Default',
  token_hash   TEXT NOT NULL UNIQUE,  -- SHA-256 hex of the raw token
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX scim_tokens_org_idx ON scim_tokens (org_id);

-- DOWN

DROP INDEX IF EXISTS scim_tokens_org_idx;
DROP TABLE IF EXISTS scim_tokens;
DROP TABLE IF EXISTS sso_configs;
ALTER TABLE orgs DROP COLUMN IF EXISTS sso_only;
ALTER TABLE orgs DROP COLUMN IF EXISTS mfa_required;
