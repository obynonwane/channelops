-- UP
CREATE INDEX IF NOT EXISTS partners_org_name_page_idx ON partners (org_id, lower(name), id);

-- DOWN
DROP INDEX IF EXISTS partners_org_name_page_idx;
