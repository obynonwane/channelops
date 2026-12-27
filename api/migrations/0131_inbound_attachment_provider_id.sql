-- UP
-- One row per provider attachment, so a retried reply records each file once and keeps the files a first attempt missed.
ALTER TABLE inbound_email_attachments ADD COLUMN provider_attachment_id TEXT;
CREATE UNIQUE INDEX inbound_email_attachments_provider_uniq
  ON inbound_email_attachments (inbound_email_id, provider_attachment_id);

-- DOWN
DROP INDEX IF EXISTS inbound_email_attachments_provider_uniq;
ALTER TABLE inbound_email_attachments DROP COLUMN IF EXISTS provider_attachment_id;
