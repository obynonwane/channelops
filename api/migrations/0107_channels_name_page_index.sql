-- UP
CREATE INDEX IF NOT EXISTS channels_org_name_page_idx ON channels (org_id, lower(name), id) WHERE removed_at IS NULL;

-- DOWN
DROP INDEX IF EXISTS channels_org_name_page_idx;
