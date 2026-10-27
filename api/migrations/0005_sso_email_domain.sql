-- UP
ALTER TABLE sso_configs ADD COLUMN email_domain TEXT UNIQUE;

-- DOWN
ALTER TABLE sso_configs DROP COLUMN email_domain;
