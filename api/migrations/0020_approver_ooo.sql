-- UP

ALTER TABLE users
  ADD COLUMN approval_unavailable_until TIMESTAMPTZ,
  ADD COLUMN approval_backup_user_id    UUID REFERENCES users(id);

-- DOWN

ALTER TABLE users DROP COLUMN approval_backup_user_id;
ALTER TABLE users DROP COLUMN approval_unavailable_until;
