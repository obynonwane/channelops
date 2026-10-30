-- UP

-- Rule engine sitting on top of endpoint monitors.
-- When a check fires, the processor evaluates each rule's conditions (all must match),
-- then executes its destinations (announce to partners, create ticket, etc.).

CREATE TABLE endpoint_monitor_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id      UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  enabled         BOOLEAN NOT NULL DEFAULT true,
  stop_on_match   BOOLEAN NOT NULL DEFAULT false,  -- skip later rules after this one fires
  cooldown_minutes INTEGER NOT NULL DEFAULT 60,     -- min gap between consecutive fires for this rule
  last_fired_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conditions joined by AND. All must be true for the rule to fire.
CREATE TABLE endpoint_monitor_rule_conditions (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id  UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  field    TEXT NOT NULL,    -- 'status_code' | 'response_time_ms' | 'body_contains' | 'consecutive_failures'
  operator TEXT NOT NULL,    -- 'eq' | 'neq' | 'gt' | 'lt' | 'contains' | 'not_contains'
  value    TEXT NOT NULL
);

-- What to do when rule fires.
CREATE TABLE endpoint_monitor_rule_destinations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id      UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,  -- 'announce_partner' | 'announce_channel' | 'create_ticket' | 'email'
  config       JSONB NOT NULL DEFAULT '{}'::jsonb
  -- 'announce_partner': { partnerId, template } — sends via their preferred channel
  -- 'announce_channel': { channelId, message }
  -- 'create_ticket':    { provider: 'linear'|'jira', projectId, title, description }
  -- 'email':            { to, subject, body }
);

-- Per-partner cooldown: prevents spamming a partner with repeated rule fires.
CREATE TABLE endpoint_monitor_rule_partner_cooldowns (
  rule_id      UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  partner_id   UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  last_fired_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (rule_id, partner_id)
);

CREATE INDEX monitor_rules_monitor_idx ON endpoint_monitor_rules(monitor_id);
CREATE INDEX monitor_rules_org_idx ON endpoint_monitor_rules(org_id);
CREATE INDEX monitor_rule_conditions_rule_idx ON endpoint_monitor_rule_conditions(rule_id);
CREATE INDEX monitor_rule_destinations_rule_idx ON endpoint_monitor_rule_destinations(rule_id);

-- DOWN

DROP TABLE IF EXISTS endpoint_monitor_rule_partner_cooldowns;
DROP TABLE IF EXISTS endpoint_monitor_rule_destinations;
DROP TABLE IF EXISTS endpoint_monitor_rule_conditions;
DROP TABLE IF EXISTS endpoint_monitor_rules;
