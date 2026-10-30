-- UP
CREATE TABLE announcement_ack_configs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE UNIQUE,
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  interval_hours  INT NOT NULL DEFAULT 24,
  deadline_at     TIMESTAMPTZ NOT NULL,
  max_reminders   INT NOT NULL DEFAULT 3,
  allow_extension BOOLEAN NOT NULL DEFAULT true,
  status          TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'paused' | 'ended' | 'completed' | 'deadline_passed'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ack_configs_org_idx ON announcement_ack_configs(org_id);
CREATE INDEX ack_configs_ann_idx ON announcement_ack_configs(announcement_id);
CREATE INDEX ack_configs_status_idx ON announcement_ack_configs(status) WHERE status IN ('active','paused');

INSERT INTO schema_migrations(version, applied_by) VALUES ('0049_ack_configs', 'migration');

-- DOWN
DROP TABLE IF EXISTS announcement_ack_configs;
DELETE FROM schema_migrations WHERE version = '0049_ack_configs';
