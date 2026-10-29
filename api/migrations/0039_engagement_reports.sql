-- UP

-- Partner engagement tracking
ALTER TABLE partners ADD COLUMN IF NOT EXISTS last_contacted_at TIMESTAMPTZ;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS engagement_status TEXT NOT NULL DEFAULT 'active'
  CHECK (engagement_status IN ('active', 'at_risk', 'inactive'));

-- First-month digest tracking on orgs
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS first_month_digest_sent_at TIMESTAMPTZ;

-- Scheduled delivery reports
CREATE TABLE IF NOT EXISTS scheduled_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id UUID REFERENCES spaces(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'monthly')),
  format TEXT NOT NULL DEFAULT 'csv' CHECK (format IN ('csv', 'pdf')),
  recipient_emails JSONB NOT NULL DEFAULT '[]',
  next_send_at TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scheduled_reports_org_idx ON scheduled_reports(org_id);
CREATE INDEX IF NOT EXISTS scheduled_reports_next_send_idx ON scheduled_reports(next_send_at) WHERE active = true;

-- DOWN
DROP TABLE IF EXISTS scheduled_reports;
ALTER TABLE partners DROP COLUMN IF EXISTS last_contacted_at;
ALTER TABLE partners DROP COLUMN IF EXISTS engagement_status;
ALTER TABLE orgs DROP COLUMN IF EXISTS first_month_digest_sent_at;
