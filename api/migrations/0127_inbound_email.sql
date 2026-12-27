-- UP
ALTER TABLE org_email_domains ADD COLUMN receiving_status TEXT NOT NULL DEFAULT 'off' CHECK (receiving_status IN ('off', 'pending', 'verified'));
ALTER TABLE org_email_domains ADD COLUMN receiving_provider TEXT;
ALTER TABLE org_email_domains ADD COLUMN reply_subdomain TEXT;

CREATE TABLE email_threads (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id          UUID REFERENCES spaces(id) ON DELETE SET NULL,
  token             TEXT NOT NULL UNIQUE,
  recipient_address TEXT NOT NULL,
  reply_domain      TEXT NOT NULL,
  announcement_id   UUID REFERENCES announcements(id) ON DELETE SET NULL,
  reminder_id       UUID REFERENCES reminder_configs(id) ON DELETE SET NULL,
  channel_id        UUID REFERENCES channels(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_threads_org_recipient_idx ON email_threads (org_id, recipient_address);
CREATE INDEX email_threads_space_idx ON email_threads (space_id) WHERE space_id IS NOT NULL;
CREATE INDEX email_threads_announcement_idx ON email_threads (announcement_id) WHERE announcement_id IS NOT NULL;
CREATE INDEX email_threads_reminder_idx ON email_threads (reminder_id) WHERE reminder_id IS NOT NULL;
CREATE INDEX email_threads_channel_idx ON email_threads (channel_id) WHERE channel_id IS NOT NULL;

CREATE TABLE inbound_emails (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id              UUID REFERENCES spaces(id) ON DELETE SET NULL,
  thread_id             UUID NOT NULL REFERENCES email_threads(id) ON DELETE CASCADE,
  provider              TEXT NOT NULL,
  provider_message_id   TEXT NOT NULL,
  message_id            TEXT,
  from_address          TEXT NOT NULL,
  from_matches_recipient BOOLEAN NOT NULL,
  automatic             BOOLEAN NOT NULL,
  subject               TEXT NOT NULL DEFAULT '',
  body_text             TEXT NOT NULL DEFAULT '',
  quoted_text           TEXT NOT NULL DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'failed')),
  received_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT inbound_emails_provider_message_uniq UNIQUE (provider, provider_message_id)
);
CREATE INDEX inbound_emails_thread_idx ON inbound_emails (thread_id, received_at);
CREATE INDEX inbound_emails_org_idx ON inbound_emails (org_id, received_at DESC);
CREATE INDEX inbound_emails_space_idx ON inbound_emails (space_id) WHERE space_id IS NOT NULL;

CREATE TABLE inbound_email_attachments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  inbound_email_id UUID NOT NULL REFERENCES inbound_emails(id) ON DELETE CASCADE,
  filename         TEXT NOT NULL,
  content_type     TEXT NOT NULL DEFAULT 'application/octet-stream',
  size             INTEGER NOT NULL DEFAULT 0,
  r2_key           TEXT,
  scan             TEXT NOT NULL DEFAULT 'pending' CHECK (scan IN ('pending', 'clean', 'infected', 'skipped')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX inbound_email_attachments_email_idx ON inbound_email_attachments (inbound_email_id);

CREATE TABLE inbound_email_rejections (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider            TEXT NOT NULL,
  provider_message_id TEXT NOT NULL,
  reason              TEXT NOT NULL CHECK (reason IN ('unknown_address', 'deleted_thread', 'too_large', 'signature', 'spam')),
  received_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT inbound_email_rejections_message_uniq UNIQUE (provider, provider_message_id)
);
CREATE INDEX inbound_email_rejections_received_idx ON inbound_email_rejections (received_at DESC);

ALTER TABLE email_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_threads_isolation ON email_threads USING (org_id = current_org_id());
ALTER TABLE inbound_emails ENABLE ROW LEVEL SECURITY;
CREATE POLICY inbound_emails_isolation ON inbound_emails USING (org_id = current_org_id());
ALTER TABLE inbound_email_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY inbound_email_attachments_isolation ON inbound_email_attachments USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_threads, inbound_emails, inbound_email_attachments TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the inbound email tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS inbound_email_attachments_isolation ON inbound_email_attachments;
DROP POLICY IF EXISTS inbound_emails_isolation ON inbound_emails;
DROP POLICY IF EXISTS email_threads_isolation ON email_threads;
DROP TABLE IF EXISTS inbound_email_rejections;
DROP TABLE IF EXISTS inbound_email_attachments;
DROP TABLE IF EXISTS inbound_emails;
DROP TABLE IF EXISTS email_threads;
ALTER TABLE org_email_domains DROP COLUMN reply_subdomain;
ALTER TABLE org_email_domains DROP COLUMN receiving_provider;
ALTER TABLE org_email_domains DROP COLUMN receiving_status;
