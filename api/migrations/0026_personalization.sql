-- UP

CREATE TABLE partner_field_definitions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  slug        TEXT NOT NULL,
  label       TEXT NOT NULL,
  field_type  TEXT NOT NULL DEFAULT 'text',
  required    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (space_id, slug)
);
CREATE INDEX partner_field_defs_space_idx ON partner_field_definitions (space_id);

CREATE TABLE partner_custom_fields (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id   UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  field_def_id UUID NOT NULL REFERENCES partner_field_definitions(id) ON DELETE CASCADE,
  value        TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (partner_id, field_def_id)
);
CREATE INDEX partner_custom_fields_partner_idx ON partner_custom_fields (partner_id);

CREATE TABLE partner_segments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id   UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  rules      JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX partner_segments_space_idx ON partner_segments (space_id);

CREATE TABLE designated_contacts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id  UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  email       TEXT,
  phone       TEXT,
  platform    TEXT,
  platform_id TEXT,
  is_primary  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX designated_contacts_partner_idx ON designated_contacts (partner_id);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0026_personalization', 'migration');

-- DOWN

DROP INDEX IF EXISTS designated_contacts_partner_idx;
DROP TABLE IF EXISTS designated_contacts;
DROP INDEX IF EXISTS partner_segments_space_idx;
DROP TABLE IF EXISTS partner_segments;
DROP INDEX IF EXISTS partner_custom_fields_partner_idx;
DROP TABLE IF EXISTS partner_custom_fields;
DROP INDEX IF EXISTS partner_field_defs_space_idx;
DROP TABLE IF EXISTS partner_field_definitions;
DELETE FROM schema_migrations WHERE version = '0026_personalization';
