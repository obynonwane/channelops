-- UP
CREATE TABLE outbound_webhook_deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id      UUID NOT NULL REFERENCES outbound_webhooks(id) ON DELETE CASCADE,
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  event_type      TEXT NOT NULL,
  payload         JSONB NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',   -- pending | delivered | failed | retrying
  attempt_count   INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  response_status INT,
  response_ms     INT,
  error           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at    TIMESTAMPTZ
);

CREATE INDEX owdel_webhook_idx  ON outbound_webhook_deliveries(webhook_id);
CREATE INDEX owdel_org_idx      ON outbound_webhook_deliveries(org_id);
CREATE INDEX owdel_status_idx   ON outbound_webhook_deliveries(status) WHERE status IN ('pending','retrying');
CREATE INDEX owdel_created_idx  ON outbound_webhook_deliveries(created_at DESC);

INSERT INTO schema_migrations(version, applied_by) VALUES ('0048_outbound_webhook_deliveries', 'migration');

-- DOWN
DROP TABLE IF EXISTS outbound_webhook_deliveries;
DELETE FROM schema_migrations WHERE version = '0048_outbound_webhook_deliveries';
