-- UP
-- A partner message is stored once per channel. Two bots in one group each receive the same message, and platforms
-- retry a webhook they think failed. Rows already stored twice keep both rows; the later copy loses its external id
-- so the index can be built. That nulling is not reversed by the DOWN: nothing records which copies it touched, and
-- the copy only repeated the id the earlier row keeps.
UPDATE monitored_messages m
SET external_msg_id = NULL
WHERE m.external_msg_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM monitored_messages o
    WHERE o.channel_id = m.channel_id
      AND o.external_msg_id = m.external_msg_id
      AND (o.received_at, o.id) < (m.received_at, m.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS monitored_messages_channel_msg_uniq
  ON monitored_messages (channel_id, external_msg_id)
  WHERE external_msg_id IS NOT NULL;

-- DOWN
DROP INDEX IF EXISTS monitored_messages_channel_msg_uniq;
