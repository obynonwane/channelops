-- UP

-- Add internal_notes column to monitored_messages for storing internal team notes
ALTER TABLE monitored_messages ADD COLUMN IF NOT EXISTS internal_notes JSONB;

-- Routing rules for alert destinations
CREATE TABLE IF NOT EXISTS routing_rules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id    UUID REFERENCES spaces(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  -- Conditions: JSONB array of {field, operator, value} — all must match (AND logic)
  conditions  JSONB NOT NULL DEFAULT '[]',
  -- Destinations: JSONB array of {type, targetId, partnerId, ...}
  destinations JSONB NOT NULL DEFAULT '[]',
  sort_order  INT NOT NULL DEFAULT 0,
  enabled     BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS routing_rules_org_idx ON routing_rules (org_id, sort_order);

-- Notification preferences per user per org
CREATE TABLE IF NOT EXISTS notification_preferences (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  -- Events the user wants emailed to them
  email_on    JSONB NOT NULL DEFAULT '["send_failed","channel_disconnected"]',
  -- Events the user wants as Slack DMs (if a Slack connection exists)
  slack_on    JSONB NOT NULL DEFAULT '[]',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, org_id)
);

-- Org-level labels for tagging partners and channels
CREATE TABLE IF NOT EXISTS labels (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id  UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name    TEXT NOT NULL,
  color   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, name)
);

-- DOWN

DROP TABLE IF EXISTS labels;
DROP TABLE IF EXISTS notification_preferences;
DROP TABLE IF EXISTS routing_rules;
ALTER TABLE monitored_messages DROP COLUMN IF EXISTS internal_notes;
