-- UP

CREATE TABLE reminder_configs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  space_id        UUID NOT NULL REFERENCES spaces(id),
  title           TEXT NOT NULL,
  message         TEXT NOT NULL,                          -- source markdown
  status          TEXT NOT NULL DEFAULT 'active',         -- active | paused | ended
  interval_hours  INTEGER NOT NULL DEFAULT 24,
  deadline_at     TIMESTAMPTZ,
  max_sends       INTEGER NOT NULL DEFAULT 10,
  created_by      UUID NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reminder_targets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id       UUID NOT NULL REFERENCES reminder_configs(id) ON DELETE CASCADE,
  channel_id        UUID NOT NULL REFERENCES channels(id),
  status            TEXT NOT NULL DEFAULT 'pending',      -- pending | acknowledged | opted_out
  send_count        INTEGER NOT NULL DEFAULT 0,
  last_sent_at      TIMESTAMPTZ,
  acknowledged_at   TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (reminder_id, channel_id)
);

CREATE INDEX reminder_configs_org_idx ON reminder_configs(org_id);
CREATE INDEX reminder_configs_space_idx ON reminder_configs(space_id);
CREATE INDEX reminder_targets_reminder_idx ON reminder_targets(reminder_id);
CREATE INDEX reminder_targets_channel_idx ON reminder_targets(channel_id);
CREATE INDEX reminder_targets_status_idx ON reminder_targets(status) WHERE status = 'pending';

-- DOWN

DROP TABLE IF EXISTS reminder_targets;
DROP TABLE IF EXISTS reminder_configs;
