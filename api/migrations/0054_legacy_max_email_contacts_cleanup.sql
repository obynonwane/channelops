-- UP
-- Companion to 0042_ensure_max_email_contacts.sql. On a database built from migrations alone, the legacy
-- plan_configs.max_email_contacts column (created there only so 0042 can run) must be gone before
-- 0055 renames email_monthly_cap TO max_email_contacts, or that rename collides.
--
-- Guarded so it can never touch live data: it only acts while 0055 has NOT been applied yet. A database
-- that already ran 0055 (every existing one) has the real, renamed max_email_contacts column holding the
-- per-plan limits, so this does nothing there.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0055_email_contacts_separate')
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'plan_configs' AND column_name = 'email_monthly_cap'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'plan_configs' AND column_name = 'max_email_contacts'
     )
  THEN
    ALTER TABLE plan_configs DROP COLUMN max_email_contacts;
  END IF;
END
$$;

-- DOWN
-- Intentionally a no-op: re-adding the legacy column is not needed to roll back.
SELECT 1;
