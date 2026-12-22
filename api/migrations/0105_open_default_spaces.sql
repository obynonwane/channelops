-- UP
-- The Default Space of a company is open to join, so a new person is never left waiting. New companies already get it
-- open; this opens it in companies created before that. Only the Spaces this changes are recorded, so the DOWN
-- closes exactly those. A Space someone re-opens by hand after this runs is closed by the DOWN too: the record keeps
-- which Spaces this migration opened, not why.
CREATE TABLE spaces_opened_by_0105 (space_id UUID PRIMARY KEY);
ALTER TABLE spaces_opened_by_0105 ENABLE ROW LEVEL SECURITY;

INSERT INTO spaces_opened_by_0105 (space_id)
SELECT id FROM spaces WHERE name = 'Default' AND status = 'active' AND open_to_join = false;

UPDATE spaces SET open_to_join = true WHERE id IN (SELECT space_id FROM spaces_opened_by_0105);

-- DOWN
DO $$
BEGIN
  IF to_regclass('spaces_opened_by_0105') IS NOT NULL THEN
    UPDATE spaces SET open_to_join = false WHERE id IN (SELECT space_id FROM spaces_opened_by_0105);
  END IF;
END $$;
DROP TABLE IF EXISTS spaces_opened_by_0105;
