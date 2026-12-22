-- UP
-- The Default Space of a company is open to join, so a new person is never left waiting. New companies already get it
-- open; this opens it in companies created before that. Only the Spaces this changes are recorded, so the DOWN
-- closes exactly those.
CREATE TABLE spaces_opened_by_0105 (space_id UUID PRIMARY KEY);

INSERT INTO spaces_opened_by_0105 (space_id)
SELECT s.id
FROM spaces s
WHERE s.open_to_join = false
  AND s.id = (
    SELECT d.id FROM spaces d WHERE d.org_id = s.org_id AND d.name = 'Default' ORDER BY d.created_at, d.id LIMIT 1
  );

UPDATE spaces SET open_to_join = true WHERE id IN (SELECT space_id FROM spaces_opened_by_0105);

-- DOWN
UPDATE spaces SET open_to_join = false WHERE id IN (SELECT space_id FROM spaces_opened_by_0105);
DROP TABLE IF EXISTS spaces_opened_by_0105;
