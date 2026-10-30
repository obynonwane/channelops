-- UP
CREATE TABLE endpoint_monitor_partner_mappings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id  UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  array_path  TEXT NOT NULL,
  id_field    TEXT NOT NULL,
  field_value TEXT NOT NULL,
  partner_id  UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (monitor_id, array_path, id_field, field_value)
);

CREATE INDEX emp_monitor_idx ON endpoint_monitor_partner_mappings(monitor_id);
CREATE INDEX emp_partner_idx ON endpoint_monitor_partner_mappings(partner_id);

INSERT INTO schema_migrations(version, applied_by) VALUES ('0050_monitor_partner_mappings', 'migration');

-- DOWN
DROP TABLE IF EXISTS endpoint_monitor_partner_mappings;
DELETE FROM schema_migrations WHERE version = '0050_monitor_partner_mappings';
