-- UP
CREATE INDEX IF NOT EXISTS announcements_org_space_page_idx ON announcements (org_id, space_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS reminder_configs_org_page_idx ON reminder_configs (org_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS block_list_org_page_idx ON block_list (org_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS partners_space_name_page_idx ON partners (space_id, lower(name), id);

-- DOWN
DROP INDEX IF EXISTS partners_space_name_page_idx;
DROP INDEX IF EXISTS block_list_org_page_idx;
DROP INDEX IF EXISTS reminder_configs_org_page_idx;
DROP INDEX IF EXISTS announcements_org_space_page_idx;
