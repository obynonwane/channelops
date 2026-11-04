-- UP
CREATE TABLE managed_bot_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  platform         TEXT NOT NULL DEFAULT 'telegram',
  bot_display_name TEXT NOT NULL,
  bot_username     TEXT NOT NULL,
  notes            TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'pending',   -- pending | fulfilled | rejected
  encrypted_token  TEXT,                              -- set by admin when fulfilled
  channel_id       UUID REFERENCES channels(id) ON DELETE SET NULL,
  admin_notes      TEXT NOT NULL DEFAULT '',
  requested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  fulfilled_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX managed_bot_requests_org_idx  ON managed_bot_requests(org_id);
CREATE INDEX managed_bot_requests_status_idx ON managed_bot_requests(status, requested_at DESC);

-- DOWN
DROP TABLE managed_bot_requests;
