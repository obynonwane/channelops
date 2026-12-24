-- UP
CREATE TABLE IF NOT EXISTS slack_install_links (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id      UUID REFERENCES spaces(id) ON DELETE SET NULL,
  created_by    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  expires_at    TIMESTAMPTZ NOT NULL,
  used_at       TIMESTAMPTZ,
  cancelled_at  TIMESTAMPTZ,
  connection_id UUID REFERENCES platform_connections(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS slack_install_links_org_created
  ON slack_install_links (org_id, created_at DESC);

ALTER TABLE slack_install_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS slack_install_links_isolation ON slack_install_links;
CREATE POLICY slack_install_links_isolation ON slack_install_links USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON slack_install_links TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to slack_install_links: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS slack_install_links_isolation ON slack_install_links;
DROP TABLE IF EXISTS slack_install_links;
