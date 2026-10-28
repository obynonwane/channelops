-- UP

CREATE TABLE system_settings (
  key         TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL,
  description TEXT        NOT NULL,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings (key, value, description) VALUES
  ('ai_format_model',        'claude-sonnet-4-6',            'Claude model used for platform-native message formatting'),
  ('ai_format_max_tokens',   '2048',                         'Max output tokens for formatting calls'),
  ('ai_classify_model',      'claude-haiku-4-5-20251001',    'Claude model used for message tone/urgency classification'),
  ('ai_classify_max_tokens', '256',                          'Max output tokens for classification calls'),
  ('local_time_send_hour',   '9',                            'Hour (0-23 UTC-offset, partner local time) at which local-time scheduled sends are dispatched'),
  ('freq_cap_window_days',   '7',                            'Rolling window in days used to count messages for frequency capping'),
  ('link_preview_timeout_ms','5000',                         'Milliseconds to wait when fetching link previews before timing out'),
  ('slack_ack_reactions',    'white_check_mark,heavy_check_mark,check,+1,thumbsup', 'Comma-separated list of Slack reaction names that count as an acknowledgment');

-- DOWN

DROP TABLE IF EXISTS system_settings;
