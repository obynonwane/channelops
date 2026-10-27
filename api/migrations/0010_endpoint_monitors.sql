-- UP

CREATE TABLE endpoint_monitors (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name                  TEXT NOT NULL,
  url                   TEXT NOT NULL,
  method                TEXT NOT NULL DEFAULT 'GET',
  interval_seconds      INTEGER NOT NULL DEFAULT 60,
  timeout_ms            INTEGER NOT NULL DEFAULT 5000,
  expected_status       INTEGER NOT NULL DEFAULT 200,
  headers               JSONB,
  body                  TEXT,
  alert_contacts        JSONB,
  alert_on_recovery     BOOLEAN NOT NULL DEFAULT TRUE,
  fail_threshold        INTEGER NOT NULL DEFAULT 2,
  consecutive_failures  INTEGER NOT NULL DEFAULT 0,
  paused                BOOLEAN NOT NULL DEFAULT FALSE,
  last_checked_at       TIMESTAMPTZ,
  last_status           TEXT,
  last_response_ms      INTEGER,
  current_incident_start TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE endpoint_monitor_results (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id       UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  status_code      INTEGER,
  response_time_ms INTEGER,
  is_up            BOOLEAN NOT NULL,
  error            TEXT,
  result_type      TEXT NOT NULL DEFAULT 'check',
  checked_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX emr_monitor_checked_idx ON endpoint_monitor_results (monitor_id, checked_at);

CREATE TABLE endpoint_monitor_maintenance_windows (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id  UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  label       TEXT,
  starts_at   TIMESTAMPTZ NOT NULL,
  ends_at     TIMESTAMPTZ NOT NULL,
  created_by  UUID NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0010_endpoint_monitors', 'migration');

-- DOWN

DELETE FROM schema_migrations WHERE version = '0010_endpoint_monitors';
DROP TABLE IF EXISTS endpoint_monitor_maintenance_windows;
DROP TABLE IF EXISTS endpoint_monitor_results;
DROP TABLE IF EXISTS endpoint_monitors;
