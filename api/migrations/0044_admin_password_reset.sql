-- UP
ALTER TABLE admin_users ADD COLUMN reset_token TEXT UNIQUE;
ALTER TABLE admin_users ADD COLUMN reset_token_expires_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE admin_users DROP COLUMN reset_token_expires_at;
ALTER TABLE admin_users DROP COLUMN reset_token;
