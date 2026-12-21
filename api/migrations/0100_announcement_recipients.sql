-- UP
ALTER TABLE announcements ADD COLUMN audience_mode TEXT NOT NULL DEFAULT 'all'
  CHECK (audience_mode IN ('all', 'audiences', 'channels'));

CREATE TABLE announcement_audiences (
  announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  audience_id      UUID NOT NULL REFERENCES audiences(id) ON DELETE CASCADE,
  PRIMARY KEY (announcement_id, audience_id)
);
CREATE INDEX announcement_audiences_audience_idx ON announcement_audiences (audience_id);

CREATE TABLE announcement_channels (
  announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  channel_id       UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  PRIMARY KEY (announcement_id, channel_id)
);
CREATE INDEX announcement_channels_channel_idx ON announcement_channels (channel_id);

ALTER TABLE announcement_audiences ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_audiences_isolation ON announcement_audiences
  USING (announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id()));
ALTER TABLE announcement_channels ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_channels_isolation ON announcement_channels
  USING (announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON announcement_audiences, announcement_channels TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the announcement recipient tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS announcement_channels_isolation ON announcement_channels;
DROP POLICY IF EXISTS announcement_audiences_isolation ON announcement_audiences;
DROP TABLE announcement_channels;
DROP TABLE announcement_audiences;
ALTER TABLE announcements DROP COLUMN audience_mode;
