-- UP
ALTER TABLE orgs
  ADD COLUMN email_msgs_this_month         INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN plan_override_email_monthly_cap INTEGER;

ALTER TABLE plan_configs
  ADD COLUMN email_monthly_cap INTEGER NOT NULL DEFAULT 5000;

-- DOWN
ALTER TABLE orgs
  DROP COLUMN IF EXISTS email_msgs_this_month,
  DROP COLUMN IF EXISTS plan_override_email_monthly_cap;

ALTER TABLE plan_configs
  DROP COLUMN IF EXISTS email_monthly_cap;
