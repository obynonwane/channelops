-- UP
ALTER TABLE channels ADD COLUMN removed_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE channels DROP COLUMN removed_at;
