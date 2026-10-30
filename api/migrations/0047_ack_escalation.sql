-- UP

-- Post-deadline ack escalation (§19.9).
-- When an ack deadline passes with non-responders: fire escalation contacts,
-- auto-create Linear/Jira tickets, badge unresponsive partners.

CREATE TABLE ack_escalation_configs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  -- How long after deadline before escalation fires
  delay_hours     INTEGER NOT NULL DEFAULT 24,
  create_ticket   BOOLEAN NOT NULL DEFAULT false,
  ticket_provider TEXT,       -- 'linear' | 'jira'
  ticket_project  TEXT,
  email_subject   TEXT,
  email_body      TEXT,
  fired_at        TIMESTAMPTZ,  -- null = not yet fired
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (announcement_id)
);

CREATE TABLE ack_escalation_contacts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id     UUID NOT NULL REFERENCES ack_escalation_configs(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Track which partners were actually escalated (for badge + audit)
CREATE TABLE ack_escalation_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id       UUID NOT NULL REFERENCES ack_escalation_configs(id) ON DELETE CASCADE,
  partner_id      UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  escalated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ticket_url      TEXT,
  email_sent      BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX ack_escalation_configs_ann_idx ON ack_escalation_configs(announcement_id);
CREATE INDEX ack_escalation_contacts_cfg_idx ON ack_escalation_contacts(config_id);
CREATE INDEX ack_escalation_events_cfg_idx ON ack_escalation_events(config_id);
CREATE INDEX ack_escalation_events_partner_idx ON ack_escalation_events(partner_id);

-- Ack extension: add extension_granted_at to announcement_acks
-- (status 'extended' already exists; this timestamps when extension was granted)
ALTER TABLE announcement_acks ADD COLUMN IF NOT EXISTS extension_granted_at TIMESTAMPTZ;

-- DOWN

ALTER TABLE announcement_acks DROP COLUMN IF EXISTS extension_granted_at;
DROP TABLE IF EXISTS ack_escalation_events;
DROP TABLE IF EXISTS ack_escalation_contacts;
DROP TABLE IF EXISTS ack_escalation_configs;
