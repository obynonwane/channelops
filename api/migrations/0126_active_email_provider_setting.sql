-- UP
INSERT INTO system_settings (key, value, description)
VALUES ('active_email_provider', 'resend', 'The email provider new sending domains are registered with, and platform mail is sent through in production.')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'active_email_provider';
