-- UP
DO $$
DECLARE removed integer;
BEGIN
  DELETE FROM campaign_announcements ca
  USING (
    SELECT l.id,
           row_number() OVER (PARTITION BY l.announcement_id ORDER BY c.created_at DESC, l.id DESC) AS rn
    FROM campaign_announcements l
    JOIN campaigns c ON c.id = l.campaign_id
  ) ranked
  WHERE ca.id = ranked.id AND ranked.rn > 1;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RAISE NOTICE 'campaign_announcements: removed % older link(s) so each announcement is in one campaign', removed;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS campaign_announcements_announcement_uniq
  ON campaign_announcements (announcement_id);

-- DOWN
DROP INDEX IF EXISTS campaign_announcements_announcement_uniq;
