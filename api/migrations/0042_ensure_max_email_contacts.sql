-- UP
-- 0042_remove_email_contact_limit.sql updates plan_configs.max_email_contacts, but no earlier migration
-- ever created that column (it was added to development databases by hand). On a database built from the
-- migrations alone, that UPDATE fails. This runs just before it (file-name order) and is a no-op wherever
-- the column already exists, so existing databases are unaffected.
ALTER TABLE plan_configs ADD COLUMN IF NOT EXISTS max_email_contacts integer NOT NULL DEFAULT 500;

-- DOWN
-- Intentionally a no-op: the column may pre-date this migration, so it is not dropped here.
SELECT 1;
