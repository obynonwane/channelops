-- UP
CREATE TABLE email_designs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  created_by  UUID NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  content     JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_designs_space_idx ON email_designs (space_id, name);
CREATE UNIQUE INDEX email_designs_space_name_idx ON email_designs (space_id, lower(name));

ALTER TABLE email_designs ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_designs_isolation ON email_designs USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_designs TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to email_designs: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

ALTER TABLE announcements ADD COLUMN email_design JSONB;
ALTER TABLE announcements ADD COLUMN email_design_id UUID REFERENCES email_designs(id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE announcements DROP COLUMN IF EXISTS email_design_id;
ALTER TABLE announcements DROP COLUMN IF EXISTS email_design;
DROP POLICY IF EXISTS email_designs_isolation ON email_designs;
DROP TABLE IF EXISTS email_designs;
