-- UP

-- Web push subscriptions (one row per browser subscription per user)
CREATE TABLE push_subscriptions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint      TEXT NOT NULL UNIQUE,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX push_subs_user_idx ON push_subscriptions(user_id);
CREATE INDEX push_subs_org_idx  ON push_subscriptions(org_id);

-- Admin session registry (for JWT revocation)
CREATE TABLE admin_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jti           TEXT UNIQUE NOT NULL,
  user_id       UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  role          TEXT NOT NULL,
  issued_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL,
  last_seen_at  TIMESTAMPTZ,
  user_agent    TEXT,
  revoked_at    TIMESTAMPTZ
);

CREATE INDEX admin_sessions_jti_idx     ON admin_sessions(jti);
CREATE INDEX admin_sessions_user_idx    ON admin_sessions(user_id);
CREATE INDEX admin_sessions_expires_idx ON admin_sessions(expires_at);

-- DOWN
DROP TABLE IF EXISTS admin_sessions;
DROP TABLE IF EXISTS push_subscriptions;
