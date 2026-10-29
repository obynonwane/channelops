-- UP

CREATE TABLE campaigns (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'draft',
  created_by  UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaign_announcements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id     UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  send_order      INT NOT NULL DEFAULT 0,
  UNIQUE (campaign_id, announcement_id)
);

CREATE INDEX campaigns_space_idx ON campaigns (space_id);
CREATE INDEX campaigns_org_idx   ON campaigns (org_id);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0028_campaigns', 'migration')
  ON CONFLICT (version) DO NOTHING;

-- DOWN

DROP TABLE IF EXISTS campaign_announcements;
DROP TABLE IF EXISTS campaigns;
DELETE FROM schema_migrations WHERE version = '0028_campaigns';
