-- UP
CREATE UNIQUE INDEX email_threads_send_uniq ON email_threads (org_id, announcement_id, channel_id, recipient_address)
  WHERE announcement_id IS NOT NULL AND channel_id IS NOT NULL;

-- DOWN
DROP INDEX IF EXISTS email_threads_send_uniq;
