-- UP

-- Add segment alert config to partner_segments
ALTER TABLE partner_segments
  ADD COLUMN IF NOT EXISTS alert_on_join BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS alert_destination JSONB;

-- Segment membership tracking (for change detection)
CREATE TABLE IF NOT EXISTS partner_segment_members (
  segment_id  UUID NOT NULL REFERENCES partner_segments(id) ON DELETE CASCADE,
  partner_id  UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (segment_id, partner_id)
);

CREATE INDEX IF NOT EXISTS psm_segment_idx ON partner_segment_members(segment_id);
CREATE INDEX IF NOT EXISTS psm_partner_idx ON partner_segment_members(partner_id);

-- Message archive feature (Scale+ plan)
ALTER TABLE orgs
  ADD COLUMN IF NOT EXISTS archive_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archive_retention_years INT DEFAULT 7,
  ADD COLUMN IF NOT EXISTS archive_s3_bucket       TEXT,
  ADD COLUMN IF NOT EXISTS archive_s3_prefix       TEXT;

CREATE TABLE IF NOT EXISTS message_archive (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  announcement_id UUID NOT NULL,
  archived_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  s3_key          TEXT,
  payload         JSONB NOT NULL,
  tamper_hash     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS message_archive_org_idx ON message_archive(org_id);
CREATE INDEX IF NOT EXISTS message_archive_ann_idx ON message_archive(announcement_id);

-- DOWN

ALTER TABLE orgs
  DROP COLUMN IF EXISTS archive_enabled,
  DROP COLUMN IF EXISTS archive_retention_years,
  DROP COLUMN IF EXISTS archive_s3_bucket,
  DROP COLUMN IF EXISTS archive_s3_prefix;

DROP TABLE IF EXISTS message_archive;
DROP TABLE IF EXISTS partner_segment_members;

ALTER TABLE partner_segments
  DROP COLUMN IF EXISTS alert_on_join,
  DROP COLUMN IF EXISTS alert_destination;
