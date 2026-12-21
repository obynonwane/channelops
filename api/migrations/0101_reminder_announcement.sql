-- UP
ALTER TABLE reminder_configs ADD COLUMN announcement_id UUID REFERENCES announcements(id) ON DELETE SET NULL;
CREATE INDEX reminder_configs_announcement_idx ON reminder_configs (announcement_id);

-- DOWN
DROP INDEX IF EXISTS reminder_configs_announcement_idx;
ALTER TABLE reminder_configs DROP COLUMN announcement_id;
