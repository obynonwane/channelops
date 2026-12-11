-- UP
INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES
  ('disabled_payment_providers', '', 'Payment providers that staff switched off, comma separated. Nothing new starts on one, and a renewal on one takes the failed-payment path.', 'migration', now())
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'disabled_payment_providers';
