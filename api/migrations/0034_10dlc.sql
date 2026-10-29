-- UP
CREATE TABLE sms_registrations (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                  UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connection_id           UUID REFERENCES platform_connections(id),
  brand_sid               TEXT,
  brand_status            TEXT NOT NULL DEFAULT 'unregistered',
  brand_failure_reason    TEXT,
  legal_name              TEXT,
  ein                     TEXT,
  brand_type              TEXT DEFAULT 'STANDARD',
  vertical                TEXT,
  website_url             TEXT,
  campaign_sid            TEXT,
  campaign_status         TEXT NOT NULL DEFAULT 'unregistered',
  campaign_failure_reason TEXT,
  use_case                TEXT,
  description             TEXT,
  sample_message_1        TEXT,
  sample_message_2        TEXT,
  brand_submitted_at      TIMESTAMPTZ,
  campaign_submitted_at   TIMESTAMPTZ,
  last_checked_at         TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0034_10dlc', 'migration');

-- DOWN
DROP TABLE IF EXISTS sms_registrations;
DELETE FROM schema_migrations WHERE version = '0034_10dlc';
