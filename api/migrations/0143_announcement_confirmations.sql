-- UP
CREATE TABLE announcement_confirmations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  ack_id           UUID NOT NULL REFERENCES announcement_acks(id) ON DELETE CASCADE,
  channel_id       UUID REFERENCES channels(id) ON DELETE SET NULL,
  discord_user_id  TEXT NOT NULL,
  display_name     TEXT NOT NULL,
  confirmed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT announcement_confirmations_person_uniq UNIQUE (ack_id, discord_user_id)
);
CREATE INDEX announcement_confirmations_ann_idx ON announcement_confirmations (announcement_id);

-- DOWN
DROP TABLE IF EXISTS announcement_confirmations;
