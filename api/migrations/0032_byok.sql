-- UP
CREATE TABLE IF NOT EXISTS org_byok_credentials (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider      text NOT NULL,
  encrypted_key text NOT NULL,
  key_hint      text NOT NULL,
  verified      boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org_id, provider)
);

CREATE INDEX IF NOT EXISTS byok_creds_org_idx ON org_byok_credentials(org_id);

-- DOWN
DROP TABLE IF EXISTS org_byok_credentials;
