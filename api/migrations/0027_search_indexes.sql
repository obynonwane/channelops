-- UP

ALTER TABLE announcements ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(source, ''))
  ) STORED;

ALTER TABLE partners ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(name, ''))
  ) STORED;

CREATE INDEX IF NOT EXISTS announcements_search_idx ON announcements USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS partners_search_idx ON partners USING GIN (search_vector);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0027_search_indexes', 'migration')
  ON CONFLICT (version) DO NOTHING;

-- DOWN

DROP INDEX IF EXISTS announcements_search_idx;
DROP INDEX IF EXISTS partners_search_idx;
ALTER TABLE announcements DROP COLUMN IF EXISTS search_vector;
ALTER TABLE partners DROP COLUMN IF EXISTS search_vector;
DELETE FROM schema_migrations WHERE version = '0027_search_indexes';
