-- UP
-- A reminder that mixed live and test channels becomes live; its test targets are opted out by the worker.
ALTER TABLE reminder_configs ADD COLUMN IF NOT EXISTS env text NOT NULL DEFAULT 'live'
  CHECK (env IN ('live', 'test'));
UPDATE reminder_configs r SET env = 'test'
WHERE EXISTS (
  SELECT 1 FROM reminder_targets t JOIN channels c ON c.id = t.channel_id
  WHERE t.reminder_id = r.id AND c.env = 'test'
) AND NOT EXISTS (
  SELECT 1 FROM reminder_targets t JOIN channels c ON c.id = t.channel_id
  WHERE t.reminder_id = r.id AND c.env = 'live'
);

-- DOWN
ALTER TABLE reminder_configs DROP COLUMN IF EXISTS env;
