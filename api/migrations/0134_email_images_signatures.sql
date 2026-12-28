-- UP
CREATE TABLE email_images (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  created_by  UUID NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_images_space_idx ON email_images (space_id, created_at DESC, id);

CREATE TABLE email_signatures (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, org_id)
);

ALTER TABLE email_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_images_isolation ON email_images USING (org_id = current_org_id());
ALTER TABLE email_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_signatures_isolation ON email_signatures USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_images TO channelops_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON email_signatures TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to email_images and email_signatures: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DROP POLICY IF EXISTS email_signatures_isolation ON email_signatures;
DROP TABLE IF EXISTS email_signatures;
DROP POLICY IF EXISTS email_images_isolation ON email_images;
DROP TABLE IF EXISTS email_images;
