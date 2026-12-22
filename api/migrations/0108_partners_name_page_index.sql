-- UP
CREATE INDEX IF NOT EXISTS partners_space_name_page_idx ON partners (org_id, space_id, lower(name), id);

-- DOWN
DROP INDEX IF EXISTS partners_space_name_page_idx;
