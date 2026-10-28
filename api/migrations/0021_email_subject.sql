-- UP
ALTER TABLE announcements ADD COLUMN email_subject TEXT;

-- DOWN
ALTER TABLE announcements DROP COLUMN email_subject;
