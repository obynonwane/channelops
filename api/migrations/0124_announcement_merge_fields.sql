-- UP
ALTER TABLE announcements ADD COLUMN merge_fields jsonb NOT NULL DEFAULT '{}'::jsonb;

-- DOWN
ALTER TABLE announcements DROP COLUMN merge_fields;
