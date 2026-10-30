-- UP

CREATE TABLE partner_channel_pauses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  paused_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (partner_id, channel_id)
);

CREATE INDEX idx_partner_channel_pauses_partner ON partner_channel_pauses (partner_id);

-- DOWN

DROP TABLE IF EXISTS partner_channel_pauses;
