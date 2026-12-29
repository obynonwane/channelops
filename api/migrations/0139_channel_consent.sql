-- UP
ALTER TABLE channels ADD COLUMN consent_confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE channels ADD COLUMN consent_confirmed_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE channels DROP COLUMN consent_confirmed_at;
ALTER TABLE channels DROP COLUMN consent_confirmed_by;
