-- UP
ALTER TABLE inbound_emails ADD COLUMN monitored_message_id UUID REFERENCES monitored_messages(id) ON DELETE SET NULL;
CREATE INDEX inbound_emails_monitored_message_idx ON inbound_emails (monitored_message_id) WHERE monitored_message_id IS NOT NULL;

-- DOWN
DROP INDEX IF EXISTS inbound_emails_monitored_message_idx;
ALTER TABLE inbound_emails DROP COLUMN monitored_message_id;
