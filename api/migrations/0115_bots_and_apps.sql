-- UP
CREATE TABLE IF NOT EXISTS connection_brandings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
  space_id      UUID REFERENCES spaces(id) ON DELETE CASCADE,
  display_name  TEXT,
  description   TEXT,
  logo_url      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS connection_brandings_default_idx
  ON connection_brandings (connection_id) WHERE space_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS connection_brandings_space_idx
  ON connection_brandings (connection_id, space_id) WHERE space_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS channel_connections (
  channel_id    UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  presence      TEXT NOT NULL DEFAULT 'unknown' CHECK (presence IN ('present', 'absent', 'unknown')),
  checked_at    TIMESTAMPTZ,
  PRIMARY KEY (channel_id, connection_id)
);

CREATE INDEX IF NOT EXISTS channel_connections_connection_idx ON channel_connections (connection_id);

INSERT INTO channel_connections (channel_id, connection_id, org_id, presence)
SELECT id, platform_connection_id, org_id, 'present' FROM channels
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS connection_audiences (
  connection_id UUID NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
  audience_id   UUID NOT NULL REFERENCES audiences(id) ON DELETE CASCADE,
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  PRIMARY KEY (connection_id, audience_id)
);

ALTER TABLE announcements ADD COLUMN IF NOT EXISTS via_connections JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE reminder_configs ADD COLUMN IF NOT EXISTS via_connections JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE connection_brandings ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE connection_audiences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connection_brandings_isolation ON connection_brandings;
DROP POLICY IF EXISTS channel_connections_isolation ON channel_connections;
DROP POLICY IF EXISTS connection_audiences_isolation ON connection_audiences;
CREATE POLICY connection_brandings_isolation ON connection_brandings USING (org_id = current_org_id());
CREATE POLICY channel_connections_isolation ON channel_connections USING (org_id = current_org_id());
CREATE POLICY connection_audiences_isolation ON connection_audiences USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON connection_brandings, channel_connections, connection_audiences TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the bot and app tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS connection_audiences_isolation ON connection_audiences;
DROP POLICY IF EXISTS channel_connections_isolation ON channel_connections;
DROP POLICY IF EXISTS connection_brandings_isolation ON connection_brandings;
ALTER TABLE reminder_configs DROP COLUMN IF EXISTS via_connections;
ALTER TABLE announcements DROP COLUMN IF EXISTS via_connections;
DROP TABLE IF EXISTS connection_audiences;
DROP TABLE IF EXISTS channel_connections;
DROP TABLE IF EXISTS connection_brandings;
