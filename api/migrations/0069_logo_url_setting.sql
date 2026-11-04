-- UP
INSERT INTO system_settings (key, value, description, updated_by, updated_at)
VALUES (
  'logo_url',
  '',
  'URL of the platform logo shown in email headers. Leave empty to display the platform name as text.',
  'migration',
  NOW()
)
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'logo_url';
