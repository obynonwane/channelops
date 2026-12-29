-- UP
ALTER TABLE email_bounces ADD COLUMN event_id TEXT;
ALTER TABLE email_bounces ADD COLUMN from_domain TEXT;

INSERT INTO system_settings (key, value, description) VALUES
  ('email_soft_bounce_count', '3', 'Soft bounces to one address within the window that put it on the block list'),
  ('email_soft_bounce_days',  '7', 'Days a soft bounce counts towards the soft-bounce limit')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key IN ('email_soft_bounce_count', 'email_soft_bounce_days');
ALTER TABLE email_bounces DROP COLUMN from_domain;
ALTER TABLE email_bounces DROP COLUMN event_id;
