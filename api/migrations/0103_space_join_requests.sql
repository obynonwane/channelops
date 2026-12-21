-- UP
CREATE TABLE space_join_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id         UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status           TEXT NOT NULL DEFAULT 'pending',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_notified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at       TIMESTAMPTZ,
  granted_role     TEXT,
  CONSTRAINT space_join_requests_status_check CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn'))
);
CREATE UNIQUE INDEX space_join_requests_one_waiting_idx ON space_join_requests (space_id, user_id) WHERE status = 'pending';
CREATE INDEX space_join_requests_space_status_idx ON space_join_requests (space_id, status);
CREATE INDEX space_join_requests_org_status_idx ON space_join_requests (org_id, status);

ALTER TABLE space_join_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY space_join_requests_isolation ON space_join_requests USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON space_join_requests TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to space_join_requests: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS space_join_requests_isolation ON space_join_requests;
DROP TABLE space_join_requests;
