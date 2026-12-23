-- UP
ALTER TABLE announcement_acks ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE announcement_acks ADD COLUMN channel_label text;
CREATE UNIQUE INDEX announcement_acks_channel_uniq
  ON announcement_acks (announcement_id, channel_id)
  WHERE partner_id IS NULL;

ALTER TABLE ack_escalation_events ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE ack_escalation_events ADD COLUMN channel_id uuid REFERENCES channels(id) ON DELETE SET NULL;
ALTER TABLE ack_escalation_events ADD COLUMN channel_label text;

-- DOWN
DELETE FROM ack_escalation_events WHERE partner_id IS NULL;
ALTER TABLE ack_escalation_events DROP COLUMN channel_label;
ALTER TABLE ack_escalation_events DROP COLUMN channel_id;
ALTER TABLE ack_escalation_events ALTER COLUMN partner_id SET NOT NULL;

DROP INDEX announcement_acks_channel_uniq;
DELETE FROM announcement_acks WHERE partner_id IS NULL;
ALTER TABLE announcement_acks DROP COLUMN channel_label;
ALTER TABLE announcement_acks ALTER COLUMN partner_id SET NOT NULL;
