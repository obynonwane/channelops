-- UP
ALTER TABLE managed_bot_requests ADD COLUMN IF NOT EXISTS requested_by uuid REFERENCES users(id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE managed_bot_requests DROP COLUMN IF EXISTS requested_by;
