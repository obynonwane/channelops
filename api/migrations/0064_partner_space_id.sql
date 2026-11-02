-- UP
ALTER TABLE partners
  ADD COLUMN space_id UUID REFERENCES spaces(id) ON DELETE CASCADE;

-- Assign existing partners to the org's first/default space (oldest by created_at)
UPDATE partners p
SET space_id = (
  SELECT s.id FROM spaces s
  WHERE s.org_id = p.org_id
  ORDER BY s.created_at ASC
  LIMIT 1
)
WHERE space_id IS NULL;

-- Now make it NOT NULL (all rows are populated)
ALTER TABLE partners
  ALTER COLUMN space_id SET NOT NULL;

CREATE INDEX idx_partners_space_id ON partners(space_id);

-- DOWN
DROP INDEX IF EXISTS idx_partners_space_id;
ALTER TABLE partners DROP COLUMN space_id;
