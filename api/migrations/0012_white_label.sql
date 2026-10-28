-- UP
ALTER TABLE orgs ADD COLUMN email_domain TEXT;
ALTER TABLE orgs ADD COLUMN email_domain_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE orgs ADD COLUMN email_domain_resend_id TEXT;
ALTER TABLE orgs ADD COLUMN custom_domain TEXT;

-- DOWN
ALTER TABLE orgs DROP COLUMN email_domain;
ALTER TABLE orgs DROP COLUMN email_domain_verified;
ALTER TABLE orgs DROP COLUMN email_domain_resend_id;
ALTER TABLE orgs DROP COLUMN custom_domain;
