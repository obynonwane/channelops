-- UP
INSERT INTO system_settings (key, value, description)
VALUES (
  'app_name',
  'ChannelOps',
  'Platform display name — shown in emails, page titles, and UI. Changing this updates everywhere without a redeploy.'
)
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'app_name';
