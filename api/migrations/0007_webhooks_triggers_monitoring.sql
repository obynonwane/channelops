-- UP

CREATE TABLE outbound_webhooks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  events      TEXT[] NOT NULL DEFAULT '{}',
  secret      TEXT NOT NULL,
  last_triggered_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX outbound_webhooks_org_idx ON outbound_webhooks (org_id);

CREATE TABLE agent_trigger_rules (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id       UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  source         TEXT NOT NULL,
  auto_approve   BOOLEAN NOT NULL DEFAULT false,
  webhook_url    TEXT NOT NULL,
  webhook_secret TEXT NOT NULL,
  last_fired_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX agent_trigger_rules_org_idx ON agent_trigger_rules (org_id);

CREATE TABLE monitored_messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  channel_id       UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  external_msg_id  TEXT,
  sender_id        TEXT,
  sender_name      TEXT,
  body             TEXT NOT NULL,
  classification   TEXT,
  -- 'question' | 'incident' | 'status' | 'ack' | 'noise' | null (pending)
  confidence       INTEGER,
  -- 0–100; null until classified
  status           TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'routed' | 'held' | 'resolved' | 'ignored'
  priority         TEXT NOT NULL DEFAULT 'normal',
  -- 'urgent' | 'normal' | 'low'
  assignee_id      UUID REFERENCES users(id),
  reclassified_by  UUID REFERENCES users(id),
  reclassified_at  TIMESTAMPTZ,
  received_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at      TIMESTAMPTZ
);

CREATE INDEX monitored_messages_org_idx     ON monitored_messages (org_id, received_at DESC);
CREATE INDEX monitored_messages_channel_idx ON monitored_messages (channel_id, received_at DESC);
CREATE INDEX monitored_messages_status_idx  ON monitored_messages (org_id, status);

-- DOWN

DROP TABLE IF EXISTS monitored_messages;
DROP TABLE IF EXISTS agent_trigger_rules;
DROP TABLE IF EXISTS outbound_webhooks;
