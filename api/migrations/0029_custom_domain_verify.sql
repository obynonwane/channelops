-- UP

ALTER TABLE orgs ADD COLUMN IF NOT EXISTS custom_domain_verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS custom_domain_verified_at TIMESTAMPTZ;

INSERT INTO schema_migrations (version, applied_by)
VALUES ('0029_custom_domain_verify', 'migration')
ON CONFLICT (version) DO NOTHING;

-- DOWN

ALTER TABLE orgs DROP COLUMN IF EXISTS custom_domain_verified_at;
ALTER TABLE orgs DROP COLUMN IF EXISTS custom_domain_verified;

DELETE FROM schema_migrations WHERE version = '0029_custom_domain_verify';
