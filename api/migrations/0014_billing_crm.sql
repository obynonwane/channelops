-- UP

ALTER TABLE orgs
  ADD COLUMN stripe_customer_id TEXT UNIQUE,
  ADD COLUMN stripe_subscription_id TEXT UNIQUE,
  ADD COLUMN stripe_subscription_status TEXT;

CREATE TABLE crm_connections (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  meta           JSONB,
  last_synced_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(org_id, provider)
);

-- DOWN
DROP TABLE crm_connections;
ALTER TABLE orgs DROP COLUMN stripe_subscription_status;
ALTER TABLE orgs DROP COLUMN stripe_subscription_id;
ALTER TABLE orgs DROP COLUMN stripe_customer_id;
