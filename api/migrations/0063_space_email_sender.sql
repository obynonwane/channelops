-- UP
ALTER TABLE spaces
  ADD COLUMN email_domain_id UUID REFERENCES org_email_domains(id) ON DELETE SET NULL,
  ADD COLUMN email_from_address TEXT NOT NULL DEFAULT '',
  ADD COLUMN email_from_name TEXT NOT NULL DEFAULT '';

ALTER TABLE announcements
  ADD COLUMN email_domain_id UUID REFERENCES org_email_domains(id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE announcements DROP COLUMN IF EXISTS email_domain_id;
ALTER TABLE spaces DROP COLUMN IF EXISTS email_domain_id, DROP COLUMN IF EXISTS email_from_address, DROP COLUMN IF EXISTS email_from_name;
