-- UP
INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES
  ('payment_retry_days', '1,3,7,14', 'Days after the first failed renewal payment on which the charge is tried again, comma separated.', 'migration', now())
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'payment_retry_days';
