-- UP
CREATE INDEX IF NOT EXISTS monitored_messages_org_page_idx ON monitored_messages (org_id, received_at DESC, id DESC);

-- DOWN
DROP INDEX IF EXISTS monitored_messages_org_page_idx;
