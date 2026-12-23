-- UP
ALTER TABLE reminder_configs ADD COLUMN IF NOT EXISTS time_zone text NOT NULL DEFAULT 'UTC';
ALTER TABLE reminder_configs ADD COLUMN IF NOT EXISTS attachment_urls text[] NOT NULL DEFAULT '{}';

-- DOWN
ALTER TABLE reminder_configs DROP COLUMN IF EXISTS attachment_urls;
ALTER TABLE reminder_configs DROP COLUMN IF EXISTS time_zone;
