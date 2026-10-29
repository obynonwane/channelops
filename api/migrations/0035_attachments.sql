-- UP
ALTER TABLE announcements ADD COLUMN attachment_urls JSONB NOT NULL DEFAULT '[]';

-- DOWN
ALTER TABLE announcements DROP COLUMN attachment_urls;
