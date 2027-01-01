-- UP
CREATE TABLE whatsapp_linked_sessions (
  connection_id  UUID PRIMARY KEY REFERENCES platform_connections(id) ON DELETE CASCADE,
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  creds_enc      TEXT,
  status         TEXT NOT NULL DEFAULT 'linking' CHECK (status IN ('linking', 'active', 'needs_relink', 'logged_out', 'paused')),
  linked_number  TEXT,
  proxy_enc      TEXT,
  last_seen_at   TIMESTAMPTZ,
  linked_at      TIMESTAMPTZ,
  warmup_until   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_linked_sessions_org_idx ON whatsapp_linked_sessions (org_id);

CREATE TABLE whatsapp_linked_keys (
  connection_id  UUID NOT NULL REFERENCES whatsapp_linked_sessions(connection_id) ON DELETE CASCADE,
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type           TEXT NOT NULL,
  key_id         TEXT NOT NULL,
  value_enc      TEXT NOT NULL,
  PRIMARY KEY (connection_id, type, key_id)
);

CREATE TABLE whatsapp_linked_risk_acceptances (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connection_id  UUID REFERENCES platform_connections(id) ON DELETE SET NULL,
  user_id        UUID NOT NULL REFERENCES users(id),
  notice_version TEXT NOT NULL,
  accepted_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_linked_risk_acceptances_org_idx ON whatsapp_linked_risk_acceptances (org_id);

CREATE TABLE whatsapp_linked_targets (
  channel_id     UUID PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  connection_id  UUID NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
  org_id         UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  jid            TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('group', 'community_announcement', 'newsletter')),
  can_post       BOOLEAN NOT NULL DEFAULT false,
  checked_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_linked_targets_connection_idx ON whatsapp_linked_targets (connection_id);

ALTER TABLE whatsapp_linked_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_linked_sessions_isolation ON whatsapp_linked_sessions USING (org_id = current_org_id());
ALTER TABLE whatsapp_linked_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_linked_keys_isolation ON whatsapp_linked_keys USING (org_id = current_org_id());
ALTER TABLE whatsapp_linked_risk_acceptances ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_linked_risk_acceptances_isolation ON whatsapp_linked_risk_acceptances USING (org_id = current_org_id());
ALTER TABLE whatsapp_linked_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_linked_targets_isolation ON whatsapp_linked_targets USING (org_id = current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_linked_sessions, whatsapp_linked_keys, whatsapp_linked_risk_acceptances, whatsapp_linked_targets TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the whatsapp_linked tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

INSERT INTO system_settings (key, value, description) VALUES
  ('wal_enabled_global',         'false', 'Switches the linked-phone WhatsApp method on for every organisation that has not been set individually'),
  ('wal_default_daily_cap',      '50',    'Messages one linked WhatsApp number may send in a UTC day once it is warmed up'),
  ('wal_warmup_days',            '7',     'Days after linking during which the lower warm-up cap applies'),
  ('wal_warmup_daily_cap',       '20',    'Messages a linked number may send in a day while warming up'),
  ('wal_burst_size',             '15',    'Messages a linked number may send in the burst window before a cool-down'),
  ('wal_burst_window_minutes',   '15',    'Length of the rolling window that counts a burst'),
  ('wal_cooldown_min_seconds',   '120',   'Shortest cool-down after a burst'),
  ('wal_cooldown_max_seconds',   '300',   'Longest cool-down after a burst'),
  ('wal_pause_min_seconds',      '3',     'Shortest random pause between two sends from one linked number'),
  ('wal_pause_max_seconds',      '10',    'Longest random pause between two sends from one linked number'),
  ('wal_typing_enabled',         'false', 'Show the typing state for a moment before each send'),
  ('wal_quiet_start',            '00:00', 'Start of the quiet hours in the organisation time zone, when nothing is sent'),
  ('wal_quiet_end',              '06:00', 'End of the quiet hours in the organisation time zone'),
  ('wal_breaker_errors',         '3',     'Errors in a row that stop a linked number sending'),
  ('wal_breaker_window_minutes', '10',    'Window in which the errors in a row are counted'),
  ('wal_breaker_open_minutes',   '45',    'Minutes a linked number stays stopped after the breaker opens'),
  ('wal_inactivity_days',        '10',    'Days without activity from the phone before the organisation is reminded to open WhatsApp'),
  ('wal_held_max_days',          '7',     'Days a held WhatsApp send waits before it fails')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key LIKE 'wal\_%';
DROP POLICY IF EXISTS whatsapp_linked_targets_isolation ON whatsapp_linked_targets;
DROP POLICY IF EXISTS whatsapp_linked_risk_acceptances_isolation ON whatsapp_linked_risk_acceptances;
DROP POLICY IF EXISTS whatsapp_linked_keys_isolation ON whatsapp_linked_keys;
DROP POLICY IF EXISTS whatsapp_linked_sessions_isolation ON whatsapp_linked_sessions;
DROP TABLE IF EXISTS whatsapp_linked_targets;
DROP TABLE IF EXISTS whatsapp_linked_risk_acceptances;
DROP TABLE IF EXISTS whatsapp_linked_keys;
DROP TABLE IF EXISTS whatsapp_linked_sessions;
