-- UP
ALTER TABLE partners ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en';

CREATE TABLE IF NOT EXISTS announcement_lang_variants (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  language        text NOT NULL,
  source          text NOT NULL,
  status          text NOT NULL DEFAULT 'draft',
  translated_by   text NOT NULL DEFAULT 'manual',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE(announcement_id, language)
);

CREATE INDEX IF NOT EXISTS lang_variants_announcement_idx ON announcement_lang_variants(announcement_id);

-- DOWN
DROP TABLE IF EXISTS announcement_lang_variants;
ALTER TABLE partners DROP COLUMN IF EXISTS preferred_language;
