-- UP
-- Rename email_monthly_cap → max_email_contacts on plan_configs
ALTER TABLE plan_configs
  RENAME COLUMN email_monthly_cap TO max_email_contacts;

-- Set sensible per-tier defaults
UPDATE plan_configs SET max_email_contacts = 500   WHERE plan = 'trial';
UPDATE plan_configs SET max_email_contacts = 500   WHERE plan = 'starter';
UPDATE plan_configs SET max_email_contacts = 2000  WHERE plan = 'pro';
UPDATE plan_configs SET max_email_contacts = 10000 WHERE plan = 'growth';
UPDATE plan_configs SET max_email_contacts = 50000 WHERE plan = 'scale';
UPDATE plan_configs SET max_email_contacts = -1    WHERE plan = 'enterprise';

-- Rename plan_override_email_monthly_cap → plan_override_email_contacts on orgs
ALTER TABLE orgs
  RENAME COLUMN plan_override_email_monthly_cap TO plan_override_email_contacts;

-- DOWN
ALTER TABLE plan_configs
  RENAME COLUMN max_email_contacts TO email_monthly_cap;

ALTER TABLE orgs
  RENAME COLUMN plan_override_email_contacts TO plan_override_email_monthly_cap;
