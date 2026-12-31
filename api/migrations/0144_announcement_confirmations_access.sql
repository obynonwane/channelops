-- UP
ALTER TABLE announcement_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_confirmations_isolation ON announcement_confirmations
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON announcement_confirmations TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to announcement_confirmations: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS announcement_confirmations_isolation ON announcement_confirmations;
ALTER TABLE announcement_confirmations DISABLE ROW LEVEL SECURITY;
