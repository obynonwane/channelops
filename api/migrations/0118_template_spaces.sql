-- UP
-- A template with no Space is shared with every Space; the existing ones stay shared (or personal) so nothing is lost.
ALTER TABLE announcement_templates ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES spaces(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS announcement_templates_space_idx ON announcement_templates (space_id);

-- DOWN
DROP INDEX IF EXISTS announcement_templates_space_idx;
ALTER TABLE announcement_templates DROP COLUMN IF EXISTS space_id;
