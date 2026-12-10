-- UP
-- Who pays: the person who made the announcement or reminder, stored on the row so it can be changed later. Nothing is
-- dropped. The switch 'credits_enforced' is off until staff turn credits on in the admin app; while it is off no send
-- checks or spends credits.
ALTER TABLE announcements ADD COLUMN payer_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reminder_configs ADD COLUMN payer_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
UPDATE announcements SET payer_user_id = created_by;
UPDATE reminder_configs SET payer_user_id = created_by;

INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES
  ('credits_enforced', 'false', 'When true, every send spends credits from the payer''s wallet. When false, sends check and spend nothing.', 'migration', now());

-- DOWN
DELETE FROM system_settings WHERE key = 'credits_enforced';
ALTER TABLE reminder_configs DROP COLUMN payer_user_id;
ALTER TABLE announcements DROP COLUMN payer_user_id;
