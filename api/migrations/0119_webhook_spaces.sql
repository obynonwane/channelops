-- UP
-- Each existing webhook is kept for every active Space of its org, so each event still reaches the same URL. The original
-- (with its delivery history) goes to the oldest active Space, or the oldest Space of any status when none is active; the
-- other active Spaces get copies. A webhook of an org with no Space at all has nowhere to go and is removed.
ALTER TABLE outbound_webhooks ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES spaces(id) ON DELETE CASCADE;

INSERT INTO outbound_webhooks (org_id, space_id, name, url, events, secret, last_triggered_at, created_at)
SELECT w.org_id, s.id, w.name, w.url, w.events, w.secret, w.last_triggered_at, w.created_at
FROM outbound_webhooks w
JOIN spaces s ON s.org_id = w.org_id AND s.status = 'active'
WHERE w.space_id IS NULL
  AND s.id <> (
    SELECT o.id FROM spaces o WHERE o.org_id = w.org_id AND o.status = 'active' ORDER BY o.created_at, o.id LIMIT 1
  );

UPDATE outbound_webhooks w
SET space_id = (
  SELECT o.id FROM spaces o WHERE o.org_id = w.org_id ORDER BY (o.status <> 'active'), o.created_at, o.id LIMIT 1
)
WHERE w.space_id IS NULL;

DELETE FROM outbound_webhooks WHERE space_id IS NULL;

ALTER TABLE outbound_webhooks ALTER COLUMN space_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS outbound_webhooks_space_idx ON outbound_webhooks (space_id);

-- DOWN
DROP INDEX IF EXISTS outbound_webhooks_space_idx;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'outbound_webhooks' AND column_name = 'space_id' AND table_schema = current_schema()
  ) THEN
    DELETE FROM outbound_webhooks w
    USING (
      SELECT h.id, row_number() OVER (PARTITION BY h.org_id, h.name, h.url, h.secret, h.events::text ORDER BY sp.created_at, sp.id) AS rank
      FROM outbound_webhooks h
      JOIN spaces sp ON sp.id = h.space_id
    ) ranked
    WHERE ranked.id = w.id AND ranked.rank > 1;
    ALTER TABLE outbound_webhooks DROP COLUMN space_id;
  END IF;
END $$;
