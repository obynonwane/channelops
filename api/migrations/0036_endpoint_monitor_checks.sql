-- UP

-- Add check condition fields to endpoint_monitors
ALTER TABLE endpoint_monitors
  ADD COLUMN IF NOT EXISTS check_type          TEXT NOT NULL DEFAULT 'status_code',
  ADD COLUMN IF NOT EXISTS check_body_contains TEXT,
  ADD COLUMN IF NOT EXISTS check_json_path     TEXT,
  ADD COLUMN IF NOT EXISTS check_json_operator TEXT DEFAULT 'eq',
  ADD COLUMN IF NOT EXISTS check_json_value    TEXT,
  ADD COLUMN IF NOT EXISTS check_response_time_ms INTEGER,
  ADD COLUMN IF NOT EXISTS auth_type           TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS auth_header_name    TEXT,
  ADD COLUMN IF NOT EXISTS auth_header_value   TEXT,
  ADD COLUMN IF NOT EXISTS auth_username       TEXT,
  ADD COLUMN IF NOT EXISTS auth_password       TEXT,
  ADD COLUMN IF NOT EXISTS auth_query_param    TEXT,
  ADD COLUMN IF NOT EXISTS auth_query_value    TEXT,
  ADD COLUMN IF NOT EXISTS alert_channel_ids   JSONB,
  ADD COLUMN IF NOT EXISTS partner_id          UUID REFERENCES partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS alert_cooldown_minutes INTEGER NOT NULL DEFAULT 240;

INSERT INTO schema_migrations (version, applied_by)
VALUES ('0036_endpoint_monitor_checks', 'migration')
ON CONFLICT DO NOTHING;

-- DOWN
ALTER TABLE endpoint_monitors
  DROP COLUMN IF EXISTS check_type,
  DROP COLUMN IF EXISTS check_body_contains,
  DROP COLUMN IF EXISTS check_json_path,
  DROP COLUMN IF EXISTS check_json_operator,
  DROP COLUMN IF EXISTS check_json_value,
  DROP COLUMN IF EXISTS check_response_time_ms,
  DROP COLUMN IF EXISTS auth_type,
  DROP COLUMN IF EXISTS auth_header_name,
  DROP COLUMN IF EXISTS auth_header_value,
  DROP COLUMN IF EXISTS auth_username,
  DROP COLUMN IF EXISTS auth_password,
  DROP COLUMN IF EXISTS auth_query_param,
  DROP COLUMN IF EXISTS auth_query_value,
  DROP COLUMN IF EXISTS alert_channel_ids,
  DROP COLUMN IF EXISTS partner_id,
  DROP COLUMN IF EXISTS alert_cooldown_minutes;

DELETE FROM schema_migrations WHERE version = '0036_endpoint_monitor_checks';
