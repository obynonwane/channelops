-- UP
ALTER TABLE announcements ADD COLUMN attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- DOWN
ALTER TABLE announcements DROP COLUMN IF EXISTS attachments;
