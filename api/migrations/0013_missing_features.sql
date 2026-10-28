-- UP

-- Announcement templates (§6.4)
CREATE TABLE announcement_templates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  created_by  UUID NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  category    TEXT,
  description TEXT,
  source      TEXT NOT NULL,
  visibility  TEXT NOT NULL DEFAULT 'org',   -- 'personal' | 'org'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Announcement draft version history (§8.11)
CREATE TABLE announcement_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  version         INTEGER NOT NULL,
  source          TEXT NOT NULL,
  saved_by        UUID NOT NULL REFERENCES users(id),
  save_type       TEXT NOT NULL DEFAULT 'manual',  -- 'manual' | 'auto' | 'ai' | 'submit'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(announcement_id, version)
);
CREATE INDEX ann_versions_ann_idx ON announcement_versions(announcement_id, version DESC);

-- Link click tracking (§8.8)
CREATE TABLE link_clicks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  partner_id      UUID REFERENCES partners(id) ON DELETE SET NULL,
  channel_id      UUID REFERENCES channels(id) ON DELETE SET NULL,
  original_url    TEXT NOT NULL,
  short_code      TEXT NOT NULL UNIQUE,
  click_count     INTEGER NOT NULL DEFAULT 0,
  first_clicked_at TIMESTAMPTZ,
  last_clicked_at  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX link_clicks_ann_idx ON link_clicks(announcement_id);

-- Frequency tracking (§6.6)
CREATE TABLE frequency_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  partner_id      UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  announcement_id UUID REFERENCES announcements(id) ON DELETE SET NULL,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX freq_log_partner_sent_idx ON frequency_log(partner_id, sent_at);

-- Partner portal tokens (§5.16)
CREATE TABLE partner_portal_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  partner_id      UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE UNIQUE,
  token           TEXT NOT NULL UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_accessed_at TIMESTAMPTZ
);

-- Email bounces (§5.10.2)
CREATE TABLE email_bounces (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  channel_id   UUID REFERENCES channels(id) ON DELETE SET NULL,
  email        TEXT NOT NULL,
  bounce_type  TEXT NOT NULL,    -- 'hard' | 'soft'
  bounce_code  TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_bounces_org_idx ON email_bounces(org_id, created_at);

-- WhatsApp session tracking (§5.5)
CREATE TABLE whatsapp_sessions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id         UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE UNIQUE,
  session_expires_at TIMESTAMPTZ,
  fallback_template_id TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Message correction log (§8.9)
CREATE TABLE correction_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  corrected_source TEXT NOT NULL,
  correction_type  TEXT NOT NULL DEFAULT 'both',  -- 'edit' | 'follow_up' | 'both'
  corrected_by    UUID NOT NULL REFERENCES users(id),
  status          TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'sent' | 'failed'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- New columns on existing tables
ALTER TABLE partners ADD COLUMN timezone TEXT;

ALTER TABLE orgs
  ADD COLUMN emergency_stop_active BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN emergency_stop_at TIMESTAMPTZ,
  ADD COLUMN freq_warn_weekly INTEGER DEFAULT 5,
  ADD COLUMN freq_block_weekly INTEGER;

ALTER TABLE announcements
  ADD COLUMN track_links BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN local_time_send BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN template_id UUID REFERENCES announcement_templates(id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE announcements DROP COLUMN template_id;
ALTER TABLE announcements DROP COLUMN local_time_send;
ALTER TABLE announcements DROP COLUMN track_links;
ALTER TABLE orgs DROP COLUMN freq_block_weekly;
ALTER TABLE orgs DROP COLUMN freq_warn_weekly;
ALTER TABLE orgs DROP COLUMN emergency_stop_at;
ALTER TABLE orgs DROP COLUMN emergency_stop_active;
ALTER TABLE partners DROP COLUMN timezone;
DROP TABLE correction_log;
DROP TABLE whatsapp_sessions;
DROP TABLE email_bounces;
DROP TABLE partner_portal_tokens;
DROP TABLE frequency_log;
DROP TABLE link_clicks;
DROP TABLE announcement_versions;
DROP TABLE announcement_templates;
