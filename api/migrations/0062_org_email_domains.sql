-- UP

CREATE TABLE org_email_domains (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  domain           TEXT NOT NULL,
  resend_domain_id TEXT,
  status           TEXT NOT NULL DEFAULT 'pending',
  from_name        TEXT NOT NULL DEFAULT '',
  from_address     TEXT NOT NULL DEFAULT '',
  dns_records      JSONB,
  is_primary       BOOLEAN NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(org_id, domain)
);

CREATE INDEX org_email_domains_org_idx ON org_email_domains(org_id, created_at);

-- DOWN

DROP TABLE IF EXISTS org_email_domains;
