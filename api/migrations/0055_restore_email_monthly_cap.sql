-- UP
-- 0055 renames email_monthly_cap -> max_email_contacts (plan_configs) and
-- plan_override_email_monthly_cap -> plan_override_email_contacts (orgs). The application schema (and the
-- 0061 per-tier quota update) still use the email_monthly_cap columns, so they were re-created on
-- development databases by hand. This makes a database built from migrations alone match.
-- IF NOT EXISTS: a no-op wherever the columns already exist (all existing databases).
ALTER TABLE plan_configs ADD COLUMN IF NOT EXISTS email_monthly_cap INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS plan_override_email_monthly_cap INTEGER;

-- DOWN
-- Roll back to the state 0055_email_contacts_separate expects: its own DOWN renames max_email_contacts and
-- plan_override_email_contacts back to these names, so they must not exist yet or the rename collides.
ALTER TABLE plan_configs DROP COLUMN IF EXISTS email_monthly_cap;
ALTER TABLE orgs DROP COLUMN IF EXISTS plan_override_email_monthly_cap;
