-- UP
ALTER TABLE channels ADD COLUMN is_shared BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE channels DROP COLUMN is_shared;
