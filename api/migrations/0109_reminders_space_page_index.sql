-- UP
CREATE INDEX IF NOT EXISTS reminder_configs_org_space_page_idx ON reminder_configs (org_id, space_id, created_at DESC, id DESC);

-- DOWN
DROP INDEX IF EXISTS reminder_configs_org_space_page_idx;
