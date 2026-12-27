-- UP
-- A customer's reply subdomain is registered at the provider as its own domain, so its id is kept apart from the sending domain's.
ALTER TABLE org_email_domains ADD COLUMN reply_provider_domain_id TEXT;

-- DOWN
ALTER TABLE org_email_domains DROP COLUMN IF EXISTS reply_provider_domain_id;
