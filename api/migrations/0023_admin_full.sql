-- UP

-- admin_users: named admin panel accounts (separate from customer users)
CREATE TABLE admin_users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'support',  -- 'super_admin' | 'support' | 'growth'
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_at  TIMESTAMPTZ
);

-- org_override_history: records every per-org limit change
CREATE TABLE org_override_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  old_value   TEXT,
  new_value   TEXT,
  reason      TEXT NOT NULL,
  expires_at  TIMESTAMPTZ,
  actor_email TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX org_override_history_org_idx ON org_override_history(org_id, created_at DESC);

-- feature_flags: global per-tier feature toggles
CREATE TABLE feature_flags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag        TEXT NOT NULL,
  tier        TEXT NOT NULL,
  enabled     BOOLEAN NOT NULL DEFAULT false,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(flag, tier)
);

INSERT INTO feature_flags (flag, tier, enabled) VALUES
  ('saml_sso',            'trial',      false),
  ('saml_sso',            'starter',    false),
  ('saml_sso',            'pro',        false),
  ('saml_sso',            'growth',     true),
  ('saml_sso',            'scale',      true),
  ('saml_sso',            'enterprise', true),
  ('scim_provisioning',   'trial',      false),
  ('scim_provisioning',   'starter',    false),
  ('scim_provisioning',   'pro',        false),
  ('scim_provisioning',   'growth',     false),
  ('scim_provisioning',   'scale',      true),
  ('scim_provisioning',   'enterprise', true),
  ('white_label',         'trial',      false),
  ('white_label',         'starter',    false),
  ('white_label',         'pro',        false),
  ('white_label',         'growth',     false),
  ('white_label',         'scale',      false),
  ('white_label',         'enterprise', true),
  ('byok_anthropic',      'trial',      false),
  ('byok_anthropic',      'starter',    false),
  ('byok_anthropic',      'pro',        false),
  ('byok_anthropic',      'growth',     false),
  ('byok_anthropic',      'scale',      false),
  ('byok_anthropic',      'enterprise', true),
  ('agent_auto_approve',  'trial',      false),
  ('agent_auto_approve',  'starter',    false),
  ('agent_auto_approve',  'pro',        false),
  ('agent_auto_approve',  'growth',     true),
  ('agent_auto_approve',  'scale',      true),
  ('agent_auto_approve',  'enterprise', true),
  ('mcp_server',          'trial',      true),
  ('mcp_server',          'starter',    true),
  ('mcp_server',          'pro',        true),
  ('mcp_server',          'growth',     true),
  ('mcp_server',          'scale',      true),
  ('mcp_server',          'enterprise', true),
  ('custom_email_domain', 'trial',      false),
  ('custom_email_domain', 'starter',    false),
  ('custom_email_domain', 'pro',        false),
  ('custom_email_domain', 'growth',     true),
  ('custom_email_domain', 'scale',      true),
  ('custom_email_domain', 'enterprise', true);

-- org_feature_overrides: per-org feature flag overrides
CREATE TABLE org_feature_overrides (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  flag        TEXT NOT NULL,
  enabled     BOOLEAN NOT NULL,
  reason      TEXT NOT NULL,
  expires_at  TIMESTAMPTZ,
  actor_email TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(org_id, flag)
);

-- admin_approval_queue: dual-approval for high-impact actions
CREATE TABLE admin_approval_queue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by    TEXT NOT NULL,
  action_type     TEXT NOT NULL,
  action_payload  JSONB NOT NULL,
  reason          TEXT NOT NULL,
  org_id          UUID REFERENCES orgs(id) ON DELETE SET NULL,
  org_name        TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  reviewed_by     TEXT,
  reviewed_at     TIMESTAMPTZ,
  review_reason   TEXT,
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '1 hour',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX admin_approval_queue_status_idx ON admin_approval_queue(status, expires_at);

-- admin_impersonation_sessions
CREATE TABLE admin_impersonation_sessions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token            TEXT NOT NULL UNIQUE,
  admin_email      TEXT NOT NULL,
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  target_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason           TEXT NOT NULL,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at         TIMESTAMPTZ,
  expires_at       TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 minutes')
);

-- New columns on orgs
ALTER TABLE orgs ADD COLUMN deleting              BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE orgs ADD COLUMN deleting_at           TIMESTAMPTZ;
ALTER TABLE orgs ADD COLUMN trial_paused_at       TIMESTAMPTZ;
ALTER TABLE orgs ADD COLUMN trial_paused_reason   TEXT;
ALTER TABLE orgs ADD COLUMN plan_override_reason  TEXT;
ALTER TABLE orgs ADD COLUMN plan_override_expires_at TIMESTAMPTZ;

-- Add actor_email to admin_audit_log
ALTER TABLE admin_audit_log ADD COLUMN actor_email TEXT;

INSERT INTO schema_migrations (version, applied_by) VALUES ('0023_admin_full', 'migration');

-- DOWN

DELETE FROM schema_migrations WHERE version = '0023_admin_full';

ALTER TABLE admin_audit_log DROP COLUMN IF EXISTS actor_email;

ALTER TABLE orgs DROP COLUMN IF EXISTS plan_override_expires_at;
ALTER TABLE orgs DROP COLUMN IF EXISTS plan_override_reason;
ALTER TABLE orgs DROP COLUMN IF EXISTS trial_paused_reason;
ALTER TABLE orgs DROP COLUMN IF EXISTS trial_paused_at;
ALTER TABLE orgs DROP COLUMN IF EXISTS deleting_at;
ALTER TABLE orgs DROP COLUMN IF EXISTS deleting;

DROP TABLE IF EXISTS admin_impersonation_sessions;
DROP INDEX IF EXISTS admin_approval_queue_status_idx;
DROP TABLE IF EXISTS admin_approval_queue;
DROP TABLE IF EXISTS org_feature_overrides;
DROP TABLE IF EXISTS feature_flags;
DROP INDEX IF EXISTS org_override_history_org_idx;
DROP TABLE IF EXISTS org_override_history;
DROP TABLE IF EXISTS admin_users;
