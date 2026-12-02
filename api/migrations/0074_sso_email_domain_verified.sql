-- UP
-- An organisation may route SAML sign-ins for an email domain only after proving, with a DNS record, that it owns the
-- domain. Existing claims start unverified, so an organisation re-verifies its domain once; until then sign-in by
-- email domain stops finding its identity provider.
ALTER TABLE sso_configs ADD COLUMN email_domain_verified BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE sso_configs DROP COLUMN IF EXISTS email_domain_verified;
