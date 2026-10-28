-- UP
ALTER TABLE orgs ADD COLUMN email_from_name TEXT;

-- DOWN
ALTER TABLE orgs DROP COLUMN email_from_name;
