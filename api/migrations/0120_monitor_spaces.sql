-- UP
-- A monitor takes the Space of its partner, or else the oldest Space of its org (an active one first). Monitors are not
-- copied: a copy would poll the same endpoint twice and send every alert twice. A rule takes its monitor's Space. Partner
-- mappings and rule destinations that name a partner or channel of another Space are removed, and the monitor says so.
ALTER TABLE endpoint_monitors ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES spaces(id) ON DELETE CASCADE;
ALTER TABLE endpoint_monitors ADD COLUMN IF NOT EXISTS attention_note text;
ALTER TABLE endpoint_monitor_rules ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES spaces(id) ON DELETE CASCADE;

UPDATE endpoint_monitors m
SET space_id = COALESCE(
  (SELECT p.space_id FROM partners p WHERE p.id = m.partner_id AND p.org_id = m.org_id),
  (SELECT o.id FROM spaces o WHERE o.org_id = m.org_id ORDER BY (o.status <> 'active'), o.created_at, o.id LIMIT 1)
)
WHERE m.space_id IS NULL;

DELETE FROM endpoint_monitors WHERE space_id IS NULL;

UPDATE endpoint_monitor_rules r SET space_id = m.space_id FROM endpoint_monitors m WHERE m.id = r.monitor_id;

WITH gone AS (
  DELETE FROM endpoint_monitor_partner_mappings mm
  USING endpoint_monitors m, partners p
  WHERE mm.monitor_id = m.id AND p.id = mm.partner_id AND p.space_id <> m.space_id
  RETURNING mm.monitor_id
)
UPDATE endpoint_monitors m
SET attention_note = concat_ws(' ', m.attention_note,
  'Removed ' || g.n || ' partner mapping' || CASE WHEN g.n = 1 THEN '' ELSE 's' END || ' that named a partner of another Space.')
FROM (SELECT monitor_id, count(*)::int AS n FROM gone GROUP BY monitor_id) g
WHERE g.monitor_id = m.id;

WITH gone AS (
  DELETE FROM endpoint_monitor_rule_destinations d
  USING endpoint_monitor_rules r, endpoint_monitors m
  WHERE d.rule_id = r.id AND r.monitor_id = m.id AND (
    (d.type = 'announce_partner' AND d.config ? 'partnerId' AND NOT EXISTS (
      SELECT 1 FROM partners p WHERE p.id::text = d.config->>'partnerId' AND p.space_id = m.space_id))
    OR
    (d.type = 'announce_channel' AND d.config ? 'channelId' AND NOT EXISTS (
      SELECT 1 FROM channel_space_assignments a WHERE a.channel_id::text = d.config->>'channelId' AND a.space_id = m.space_id))
  )
  RETURNING r.monitor_id
)
UPDATE endpoint_monitors m
SET attention_note = concat_ws(' ', m.attention_note,
  'Removed ' || g.n || ' rule destination' || CASE WHEN g.n = 1 THEN '' ELSE 's' END || ' that named a partner or channel of another Space.')
FROM (SELECT monitor_id, count(*)::int AS n FROM gone GROUP BY monitor_id) g
WHERE g.monitor_id = m.id;

UPDATE endpoint_monitors m
SET alert_channel_ids = COALESCE((
  SELECT jsonb_agg(c.value)
  FROM jsonb_array_elements(m.alert_channel_ids) AS c(value)
  WHERE EXISTS (
    SELECT 1 FROM channel_space_assignments a WHERE a.channel_id::text = c.value #>> '{}' AND a.space_id = m.space_id)
), '[]'::jsonb),
  attention_note = concat_ws(' ', m.attention_note, 'Removed alert channels that belong to another Space.')
WHERE jsonb_typeof(m.alert_channel_ids) = 'array' AND EXISTS (
  SELECT 1 FROM jsonb_array_elements(m.alert_channel_ids) AS c(value)
  WHERE NOT EXISTS (
    SELECT 1 FROM channel_space_assignments a WHERE a.channel_id::text = c.value #>> '{}' AND a.space_id = m.space_id)
);

ALTER TABLE endpoint_monitors ALTER COLUMN space_id SET NOT NULL;
ALTER TABLE endpoint_monitor_rules ALTER COLUMN space_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS endpoint_monitors_space_idx ON endpoint_monitors (space_id);
CREATE INDEX IF NOT EXISTS endpoint_monitor_rules_space_idx ON endpoint_monitor_rules (space_id);

-- DOWN
DROP INDEX IF EXISTS endpoint_monitor_rules_space_idx;
DROP INDEX IF EXISTS endpoint_monitors_space_idx;
ALTER TABLE endpoint_monitor_rules DROP COLUMN IF EXISTS space_id;
ALTER TABLE endpoint_monitors DROP COLUMN IF EXISTS attention_note;
ALTER TABLE endpoint_monitors DROP COLUMN IF EXISTS space_id;
