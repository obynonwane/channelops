-- UP
ALTER TABLE admin_users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE admin_users ADD COLUMN invite_token TEXT UNIQUE;
ALTER TABLE admin_users ADD COLUMN invite_expires_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE admin_users DROP COLUMN invite_expires_at;
ALTER TABLE admin_users DROP COLUMN invite_token;
ALTER TABLE admin_users ALTER COLUMN password_hash SET NOT NULL;
