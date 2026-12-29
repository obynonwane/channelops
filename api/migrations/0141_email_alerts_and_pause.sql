-- UP
ALTER TABLE orgs ADD COLUMN email_paused_at TIMESTAMPTZ;
ALTER TABLE orgs ADD COLUMN email_paused_reason TEXT;

CREATE TABLE email_deliverability_alerts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  level         TEXT NOT NULL,
  kind          TEXT NOT NULL,
  rate          NUMERIC NOT NULL,
  sends         INTEGER NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ
);
CREATE INDEX email_deliverability_alerts_open_idx ON email_deliverability_alerts (org_id, kind, level) WHERE resolved_at IS NULL;

ALTER TABLE email_deliverability_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_deliverability_alerts_isolation ON email_deliverability_alerts USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_deliverability_alerts TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to email_deliverability_alerts: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

INSERT INTO system_settings (key, value, description) VALUES
  ('email_alert_warn_bounce_rate',     '2',    'Percent of emails bounced over 7 days that raises an alert'),
  ('email_alert_warn_complaint_rate',  '0.1',  'Percent of emails reported as spam over 7 days that raises an alert'),
  ('email_alert_pause_bounce_rate',    '5',    'Percent of emails bounced over 7 days that pauses an organisation''s email'),
  ('email_alert_pause_complaint_rate', '0.3',  'Percent of emails reported as spam over 7 days that pauses an organisation''s email'),
  ('email_alert_min_sends',            '100',  'Emails sent in 7 days before a rate is judged'),
  ('email_alert_auto_pause',           'true', 'Whether reaching a pause rate pauses the organisation''s email by itself'),
  ('email_alert_recipients',           '',     'Staff addresses that get an email when an alert is raised, separated by commas')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key LIKE 'email_alert_%';
DROP POLICY IF EXISTS email_deliverability_alerts_isolation ON email_deliverability_alerts;
DROP TABLE IF EXISTS email_deliverability_alerts;
ALTER TABLE orgs DROP COLUMN email_paused_reason;
ALTER TABLE orgs DROP COLUMN email_paused_at;
