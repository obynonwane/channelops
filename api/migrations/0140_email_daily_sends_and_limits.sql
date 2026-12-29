-- UP
CREATE TABLE email_daily_sends (
  org_id  UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  domain  TEXT NOT NULL,
  day     DATE NOT NULL,
  sent    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, domain, day)
);

ALTER TABLE email_daily_sends ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_daily_sends_isolation ON email_daily_sends USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_daily_sends TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to email_daily_sends: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

INSERT INTO system_settings (key, value, description) VALUES
  ('email_limit_start_per_day',  '200',   'Emails a new sending domain may send on its first day'),
  ('email_limit_growth_factor',  '2',     'The daily limit of a sending domain grows by this factor each day it sends'),
  ('email_limit_max_per_day',    '50000', 'The most emails one sending domain may send in a day (set to the sending account limit)')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key IN ('email_limit_start_per_day', 'email_limit_growth_factor', 'email_limit_max_per_day') OR key LIKE 'email_limit_org_%';
DROP POLICY IF EXISTS email_daily_sends_isolation ON email_daily_sends;
DROP TABLE IF EXISTS email_daily_sends;
