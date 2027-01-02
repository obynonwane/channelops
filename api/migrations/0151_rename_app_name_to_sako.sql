-- UP
UPDATE system_settings SET value = 'Sako', updated_at = now() WHERE key = 'app_name' AND value = 'ChannelOps';

-- DOWN
UPDATE system_settings SET value = 'ChannelOps', updated_at = now() WHERE key = 'app_name' AND value = 'Sako';
