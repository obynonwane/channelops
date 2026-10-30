-- UP

-- DSAR (Data Subject Access Request) tracking
CREATE TABLE dsar_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  subject_email TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('export', 'delete')),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  download_url TEXT,
  expires_at   TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON dsar_requests(org_id, created_at DESC);

-- Legal holds
CREATE TABLE legal_holds (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  hold_from   TIMESTAMPTZ,
  hold_to     TIMESTAMPTZ,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  active      BOOLEAN NOT NULL DEFAULT true,
  record_count INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at TIMESTAMPTZ,
  released_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX ON legal_holds(org_id, active);

CREATE TABLE legal_hold_items (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id   UUID NOT NULL REFERENCES legal_holds(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('announcement', 'conversation', 'partner')),
  item_id   UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hold_id, item_id)
);
CREATE INDEX ON legal_hold_items(hold_id);
CREATE INDEX ON legal_hold_items(item_id);

-- SLA configs
CREATE TABLE sla_configs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id              UUID REFERENCES spaces(id) ON DELETE CASCADE,
  name                  TEXT NOT NULL,
  response_time_minutes INT NOT NULL DEFAULT 60,
  priority              TEXT NOT NULL DEFAULT 'urgent' CHECK (priority IN ('urgent', 'normal', 'low', 'all')),
  breach_alert_channel_ids JSONB NOT NULL DEFAULT '[]',
  active                BOOLEAN NOT NULL DEFAULT true,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON sla_configs(org_id, active);

-- SLA breaches log
CREATE TABLE sla_breaches (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL,
  config_id             UUID REFERENCES sla_configs(id) ON DELETE SET NULL,
  conversation_id       UUID REFERENCES monitored_messages(id) ON DELETE CASCADE,
  breached_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at           TIMESTAMPTZ,
  response_time_minutes INT,
  alert_sent            BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX ON sla_breaches(org_id, breached_at DESC);
CREATE INDEX ON sla_breaches(conversation_id);

-- Usage caps: WhatsApp + SMS monthly counters on orgs
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS whatsapp_msgs_this_month INT NOT NULL DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS sms_msgs_this_month INT NOT NULL DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS ai_classifications_this_month INT NOT NULL DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS usage_reset_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', now());

-- DOWN
ALTER TABLE orgs DROP COLUMN IF EXISTS whatsapp_msgs_this_month;
ALTER TABLE orgs DROP COLUMN IF EXISTS sms_msgs_this_month;
ALTER TABLE orgs DROP COLUMN IF EXISTS ai_classifications_this_month;
ALTER TABLE orgs DROP COLUMN IF EXISTS usage_reset_at;
DROP TABLE IF EXISTS sla_breaches;
DROP TABLE IF EXISTS sla_configs;
DROP TABLE IF EXISTS legal_hold_items;
DROP TABLE IF EXISTS legal_holds;
DROP TABLE IF EXISTS dsar_requests;
