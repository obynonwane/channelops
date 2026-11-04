-- UP
-- Extend plan_configs with credit allocations and billing parameters
ALTER TABLE plan_configs
  ADD COLUMN sms_credits_monthly        INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN whatsapp_credits_monthly   INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN line_credits_monthly       INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN viber_credits_monthly      INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN sms_reservation_cost_3mo   INTEGER NOT NULL DEFAULT 45,
  ADD COLUMN sms_reservation_cost_6mo   INTEGER NOT NULL DEFAULT 80,
  ADD COLUMN sms_reservation_cost_12mo  INTEGER NOT NULL DEFAULT 150,
  ADD COLUMN annual_discount_months     INTEGER NOT NULL DEFAULT 10;

-- Backfill known tiers with current hardcoded values
UPDATE plan_configs SET
  sms_credits_monthly = 500, whatsapp_credits_monthly = 500,
  line_credits_monthly = 500, viber_credits_monthly = 500,
  monthly_price_cents = 9900, annual_discount_months = 10
WHERE plan IN ('starter', 'trial');

UPDATE plan_configs SET
  sms_credits_monthly = 2000, whatsapp_credits_monthly = 2000,
  line_credits_monthly = 2000, viber_credits_monthly = 2000,
  monthly_price_cents = 19900
WHERE plan = 'pro';

UPDATE plan_configs SET
  sms_credits_monthly = 5000, whatsapp_credits_monthly = 5000,
  line_credits_monthly = 5000, viber_credits_monthly = 5000,
  monthly_price_cents = 39900
WHERE plan = 'growth';

UPDATE plan_configs SET
  sms_credits_monthly = 15000, whatsapp_credits_monthly = 15000,
  line_credits_monthly = 15000, viber_credits_monthly = 15000,
  monthly_price_cents = 79900
WHERE plan IN ('scale', 'enterprise');

-- Seed system_settings with operational parameters
INSERT INTO system_settings (key, value) VALUES
  ('trial_duration_days',                   '14'),
  ('rate_limit_global_rpm',                 '120'),
  ('rate_limit_auth_rpm',                   '10'),
  ('email_overage_rate_per_thousand_cents', '250'),
  ('webhook_retry_delays_ms',              '[0,600000,3600000,21600000]'),
  ('max_announcement_attempts',             '5'),
  ('circuit_breaker_failure_threshold',     '3'),
  ('circuit_breaker_window_hours',          '24'),
  ('line_free_monthly_quota',               '500'),
  ('line_credit_rate',                      '2')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key IN (
  'trial_duration_days',
  'rate_limit_global_rpm',
  'rate_limit_auth_rpm',
  'email_overage_rate_per_thousand_cents',
  'webhook_retry_delays_ms',
  'max_announcement_attempts',
  'circuit_breaker_failure_threshold',
  'circuit_breaker_window_hours',
  'line_free_monthly_quota',
  'line_credit_rate'
);

ALTER TABLE plan_configs
  DROP COLUMN IF EXISTS sms_credits_monthly,
  DROP COLUMN IF EXISTS whatsapp_credits_monthly,
  DROP COLUMN IF EXISTS line_credits_monthly,
  DROP COLUMN IF EXISTS viber_credits_monthly,
  DROP COLUMN IF EXISTS sms_reservation_cost_3mo,
  DROP COLUMN IF EXISTS sms_reservation_cost_6mo,
  DROP COLUMN IF EXISTS sms_reservation_cost_12mo,
  DROP COLUMN IF EXISTS annual_discount_months;
