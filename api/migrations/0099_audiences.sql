-- UP
CREATE TABLE audiences (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX audiences_org_name_idx ON audiences (org_id, lower(name));

CREATE TABLE channel_audiences (
  channel_id   UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  audience_id  UUID NOT NULL REFERENCES audiences(id) ON DELETE RESTRICT,
  PRIMARY KEY (channel_id, audience_id)
);
CREATE INDEX channel_audiences_audience_idx ON channel_audiences (audience_id);

-- Every channel that exists today, removed ones too, goes into one audience called General.
INSERT INTO audiences (org_id, name)
SELECT DISTINCT org_id, 'General' FROM channels;

INSERT INTO channel_audiences (channel_id, audience_id)
SELECT c.id, a.id FROM channels c JOIN audiences a ON a.org_id = c.org_id AND lower(a.name) = 'general';

ALTER TABLE audiences ENABLE ROW LEVEL SECURITY;
CREATE POLICY audiences_isolation ON audiences USING (org_id = current_org_id());
ALTER TABLE channel_audiences ENABLE ROW LEVEL SECURITY;
CREATE POLICY channel_audiences_isolation ON channel_audiences USING (channel_id IN (SELECT id FROM channels WHERE org_id = current_org_id()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON audiences, channel_audiences TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the audience tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS channel_audiences_isolation ON channel_audiences;
DROP POLICY IF EXISTS audiences_isolation ON audiences;
DROP TABLE channel_audiences;
DROP TABLE audiences;
