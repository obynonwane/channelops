-- UP

CREATE TABLE announcement_acks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  partner_id      UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  channel_id      UUID REFERENCES channels(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'acknowledged' | 'extended'
  ack_token       TEXT UNIQUE,
  acknowledged_at TIMESTAMPTZ,
  extension_note  TEXT,
  platform        TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(announcement_id, partner_id)
);
CREATE INDEX ann_acks_ann_idx ON announcement_acks(announcement_id);
CREATE INDEX ann_acks_partner_idx ON announcement_acks(partner_id);
CREATE INDEX ann_acks_token_idx ON announcement_acks(ack_token);

ALTER TABLE announcements
  ADD COLUMN request_ack BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN ack_deadline_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE announcements DROP COLUMN ack_deadline_at;
ALTER TABLE announcements DROP COLUMN request_ack;
DROP TABLE announcement_acks;
