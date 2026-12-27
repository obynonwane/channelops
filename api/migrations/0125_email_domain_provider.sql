-- UP
ALTER TABLE org_email_domains ADD COLUMN provider text NOT NULL DEFAULT 'resend';
ALTER TABLE org_email_domains ADD COLUMN provider_domain_id text;
UPDATE org_email_domains SET provider_domain_id = resend_domain_id;

-- DOWN
ALTER TABLE org_email_domains DROP COLUMN provider_domain_id;
ALTER TABLE org_email_domains DROP COLUMN provider;
