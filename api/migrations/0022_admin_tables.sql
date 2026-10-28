-- UP

ALTER TABLE orgs ADD COLUMN suspended_at TIMESTAMPTZ;
ALTER TABLE orgs ADD COLUMN suspended_reason TEXT;

CREATE TABLE admin_audit_log (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_role    TEXT NOT NULL,        -- 'admin' | 'superadmin'
  action        TEXT NOT NULL,        -- e.g. 'org.plan_change', 'org.suspend', 'trial.extend'
  target_type   TEXT,                 -- 'org' | 'plan_config' | 'user'
  target_id     TEXT,
  target_name   TEXT,                 -- human-readable label for the audit log UI
  before_state  JSONB,
  after_state   JSONB,
  reason        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trial_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  event_type  TEXT NOT NULL,          -- 'extended' | 'reset' | 'converted' | 'expired'
  days_added  INT,                    -- for 'extended'
  actor_role  TEXT NOT NULL,          -- 'system' | 'admin' | 'superadmin'
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX trial_events_org_idx ON trial_events (org_id, created_at DESC);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0022_admin_tables', 'migration');

-- DOWN

DROP INDEX IF EXISTS trial_events_org_idx;
DROP TABLE IF EXISTS trial_events;
DROP TABLE IF EXISTS admin_audit_log;
ALTER TABLE orgs DROP COLUMN IF EXISTS suspended_reason;
ALTER TABLE orgs DROP COLUMN IF EXISTS suspended_at;
DELETE FROM schema_migrations WHERE version = '0022_admin_tables';
