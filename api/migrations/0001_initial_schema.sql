-- UP

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ─── ORGANISATIONS ─────────────────────────────────────────────────────────

CREATE TABLE orgs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  plan          TEXT NOT NULL DEFAULT 'trial',
  -- 'trial' | 'starter' | 'pro' | 'growth' | 'scale' | 'enterprise'
  display_name  TEXT,
  logo_url      TEXT,
  trial_ends_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── IDENTITY & AUTH ───────────────────────────────────────────────────────

CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  password_hash  TEXT,                     -- NULL if SSO-only
  org_id         UUID NOT NULL REFERENCES orgs(id),
  org_role       TEXT,                     -- 'org_owner' | 'org_admin' | NULL (space-only)
  mfa_secret     TEXT,                     -- TOTP secret (encrypted at rest)
  mfa_enabled    BOOLEAN NOT NULL DEFAULT false,
  sso_provider   TEXT,                     -- 'google' | 'microsoft' | 'saml' | NULL
  sso_subject    TEXT,                     -- IdP subject identifier
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_at TIMESTAMPTZ,
  -- Enforces at most one active org_owner per org at the DB level.
  CONSTRAINT one_owner_per_org
    EXCLUDE USING GIST (org_id WITH =)
    WHERE (org_role = 'org_owner' AND deactivated_at IS NULL)
);

-- ─── SPACES ────────────────────────────────────────────────────────────────

CREATE TABLE spaces (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id),
  name          TEXT NOT NULL,
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'archived'
  approval_mode BOOLEAN NOT NULL DEFAULT false,
  created_by    UUID NOT NULL REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at   TIMESTAMPTZ,
  UNIQUE (org_id, name)
);

CREATE TABLE space_members (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID NOT NULL REFERENCES spaces(id),
  user_id  UUID NOT NULL REFERENCES users(id),
  role     TEXT NOT NULL,
  -- 'space_admin' | 'space_operator' | 'space_drafter' | 'space_viewer'
  added_by UUID NOT NULL REFERENCES users(id),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id)
);

-- ─── PLATFORM CONNECTIONS ──────────────────────────────────────────────────
-- One record per platform credential at org level.
-- Credentials (tokens, keys) are stored in secrets manager, NOT here.

CREATE TABLE platform_connections (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  platform   TEXT NOT NULL,
  -- 'slack' | 'teams' | 'telegram' | 'whatsapp' | 'discord' | 'email' | 'sms' |
  -- 'line' | 'viber' | 'google_chat' | 'mattermost' | 'rocketchat'
  name       TEXT NOT NULL,   -- e.g. "Acme Slack Workspace"
  status     TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'pending' | 'pending_meta' | 'pending_10dlc' | 'disconnected'
  meta       JSONB,
  -- slack:    {team_id, team_name, bot_user_id}
  -- telegram: {bot_id, bot_username, webhook_url}
  -- discord:  {guild_id, guild_name, bot_user_id}
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── PARTNERS ──────────────────────────────────────────────────────────────

CREATE TABLE partners (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  name       TEXT NOT NULL,
  meta       JSONB,            -- {website, notes, crm_id}
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── CHANNELS ──────────────────────────────────────────────────────────────
-- One record per sendable channel (Slack channel, Telegram group, etc.).

CREATE TABLE channels (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                 UUID NOT NULL REFERENCES orgs(id),
  platform_connection_id UUID NOT NULL REFERENCES platform_connections(id),
  partner_id             UUID REFERENCES partners(id),
  platform               TEXT NOT NULL,
  external_id            TEXT NOT NULL,   -- Slack channel ID, Telegram chat_id, etc.
  name                   TEXT NOT NULL,
  env                    TEXT NOT NULL DEFAULT 'live',
  -- 'live' (sends to real partners) | 'test' (sends to operator only)
  monitor                BOOLEAN NOT NULL DEFAULT false,
  send_only              BOOLEAN NOT NULL DEFAULT false,
  noise_threshold        TEXT NOT NULL DEFAULT 'balanced',
  -- 'strict' | 'balanced' | 'permissive'
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, platform, external_id)
);

CREATE TABLE channel_health (
  channel_id      UUID PRIMARY KEY REFERENCES channels(id),
  status          TEXT NOT NULL DEFAULT 'connected',
  -- 'connected' | 'disconnected' | 'pending'
  last_checked_at TIMESTAMPTZ,
  disconnected_at TIMESTAMPTZ
);

-- Channel → Space assignment (one channel, one primary space; optional sharing)
CREATE TABLE channel_space_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id  UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  is_primary  BOOLEAN NOT NULL DEFAULT true,
  share_mode  TEXT,   -- 'send_enabled' | 'view_only' (only when is_primary = false)
  assigned_by UUID NOT NULL REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel_id, space_id)
);

-- ─── INVITES ───────────────────────────────────────────────────────────────

CREATE TABLE org_invites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  email       TEXT NOT NULL,
  org_role    TEXT,    -- 'org_admin' | NULL
  invited_by  UUID NOT NULL REFERENCES users(id),
  token       TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days',
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per space the invite grants access to
CREATE TABLE org_invite_spaces (
  invite_id UUID NOT NULL REFERENCES org_invites(id),
  space_id  UUID NOT NULL REFERENCES spaces(id),
  role      TEXT NOT NULL,
  PRIMARY KEY (invite_id, space_id)
);

-- ─── ANNOUNCEMENTS ─────────────────────────────────────────────────────────

CREATE TABLE announcements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  space_id    UUID NOT NULL REFERENCES spaces(id),
  title       TEXT NOT NULL,
  source      TEXT NOT NULL,   -- operator-authored Markdown (source of truth)
  status      TEXT NOT NULL DEFAULT 'draft',
  -- 'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'
  send_at     TIMESTAMPTZ,     -- NULL = send immediately on approval
  created_by  UUID NOT NULL REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-platform rendered version (one per platform, fanned out to all channels on that platform)
CREATE TABLE variants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  platform        TEXT NOT NULL,
  payload         JSONB NOT NULL,  -- {title, text} or platform-specific structure
  UNIQUE (announcement_id, platform)
);

-- Per-channel send outcome
CREATE TABLE delivery_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  channel_id      UUID NOT NULL REFERENCES channels(id),
  status          TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'sent' | 'failed' | 'skipped'
  sent_at         TIMESTAMPTZ,
  error           TEXT,
  message_id      TEXT,    -- platform message ID (for threading, ack tracking)
  attempt_count   INT NOT NULL DEFAULT 0,
  UNIQUE (announcement_id, channel_id)
);

-- ─── BLOCK LIST ────────────────────────────────────────────────────────────

CREATE TABLE block_list (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  identifier TEXT NOT NULL,   -- email, phone, Telegram @username, etc.
  platform   TEXT,            -- NULL = block on all platforms
  reason     TEXT,            -- 'unsubscribe' | 'bounce' | 'manual' | 'stop'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, identifier, platform)
);

-- ─── ORG LABELS ────────────────────────────────────────────────────────────

CREATE TABLE org_labels (
  id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES orgs(id),
  name   TEXT NOT NULL,
  color  TEXT,
  UNIQUE (org_id, name)
);

-- ─── AUDIT LOG ─────────────────────────────────────────────────────────────

CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  space_id    UUID REFERENCES spaces(id),   -- NULL for org-level actions
  actor_id    UUID NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL,    -- 'announcement.sent' | 'member.invited' | etc.
  target_type TEXT,             -- 'announcement' | 'member' | 'space' | 'channel' | etc.
  target_id   TEXT,
  metadata    JSONB,
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── INDEXES ───────────────────────────────────────────────────────────────

CREATE INDEX announcements_org_idx   ON announcements (org_id, created_at DESC);
CREATE INDEX announcements_space_idx ON announcements (space_id, created_at DESC);
CREATE INDEX delivery_log_announcement_idx ON delivery_log (announcement_id);
CREATE INDEX delivery_log_channel_idx      ON delivery_log (channel_id);
CREATE INDEX channels_org_idx ON channels (org_id);
CREATE INDEX audit_log_org_idx   ON audit_log (org_id, created_at DESC);
CREATE INDEX audit_log_space_idx ON audit_log (space_id, created_at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, created_at DESC);

-- DOWN

DROP INDEX IF EXISTS audit_log_actor_idx;
DROP INDEX IF EXISTS audit_log_space_idx;
DROP INDEX IF EXISTS audit_log_org_idx;
DROP INDEX IF EXISTS channels_org_idx;
DROP INDEX IF EXISTS delivery_log_channel_idx;
DROP INDEX IF EXISTS delivery_log_announcement_idx;
DROP INDEX IF EXISTS announcements_space_idx;
DROP INDEX IF EXISTS announcements_org_idx;

DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS org_labels;
DROP TABLE IF EXISTS block_list;
DROP TABLE IF EXISTS delivery_log;
DROP TABLE IF EXISTS variants;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS org_invite_spaces;
DROP TABLE IF EXISTS org_invites;
DROP TABLE IF EXISTS channel_space_assignments;
DROP TABLE IF EXISTS channel_health;
DROP TABLE IF EXISTS channels;
DROP TABLE IF EXISTS partners;
DROP TABLE IF EXISTS platform_connections;
DROP TABLE IF EXISTS space_members;
DROP TABLE IF EXISTS spaces;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS orgs;

DROP EXTENSION IF EXISTS btree_gist;
DROP EXTENSION IF EXISTS "uuid-ossp";

-- schema_migrations is managed by the runner and is intentionally NOT dropped here.
