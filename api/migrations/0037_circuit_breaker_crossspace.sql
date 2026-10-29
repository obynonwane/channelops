-- UP

-- Circuit breaker columns on channel_health
ALTER TABLE channel_health
  ADD COLUMN IF NOT EXISTS circuit_open BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS circuit_open_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS circuit_open_reason TEXT,
  ADD COLUMN IF NOT EXISTS failure_count_24h INTEGER NOT NULL DEFAULT 0;

-- Payment failure tracking and renewal date on orgs
ALTER TABLE orgs
  ADD COLUMN IF NOT EXISTS payment_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_failure_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS read_only_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_renews_at TIMESTAMPTZ;

-- Space archival: add archived_by if missing (archived_at already exists from initial schema)
ALTER TABLE spaces
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES users(id);

-- DOWN

ALTER TABLE channel_health
  DROP COLUMN IF EXISTS circuit_open,
  DROP COLUMN IF EXISTS circuit_open_at,
  DROP COLUMN IF EXISTS circuit_open_reason,
  DROP COLUMN IF EXISTS failure_count_24h;

ALTER TABLE orgs
  DROP COLUMN IF EXISTS payment_failed_at,
  DROP COLUMN IF EXISTS payment_failure_count,
  DROP COLUMN IF EXISTS read_only_at,
  DROP COLUMN IF EXISTS subscription_renews_at;

ALTER TABLE spaces
  DROP COLUMN IF EXISTS archived_by;
