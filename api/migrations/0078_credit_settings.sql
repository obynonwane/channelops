-- UP
-- Staff-set credit settings. Nothing here is a price or an allowance chosen by engineering: the seeded values are zero or
-- the defaults the owner decided (14 grace days, alert levels 80 and 100), and staff set the rest in the admin app.
CREATE TABLE credit_types (
  credit_type                TEXT PRIMARY KEY CHECK (credit_type IN ('email', 'sms', 'whatsapp', 'line', 'viber', 'ai')),
  allowance_per_seat_monthly INTEGER NOT NULL DEFAULT 0 CHECK (allowance_per_seat_monthly >= 0),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO credit_types (credit_type) VALUES ('email'), ('sms'), ('whatsapp'), ('line'), ('viber'), ('ai');

-- country 'XX' and category 'default' are the fallbacks when a country or category has no row of its own.
CREATE TABLE credit_rates (
  credit_type     TEXT NOT NULL REFERENCES credit_types(credit_type),
  country         TEXT NOT NULL,
  category        TEXT NOT NULL,
  credits_per_send INTEGER NOT NULL CHECK (credits_per_send > 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (credit_type, country, category)
);

INSERT INTO credit_rates (credit_type, country, category, credits_per_send)
SELECT 'whatsapp', country_code, category, credits FROM wa_country_rates WHERE credits > 0;

INSERT INTO credit_rates (credit_type, country, category, credits_per_send)
SELECT 'viber', country_code, category, credits FROM viber_country_rates WHERE credits > 0;

INSERT INTO credit_rates (credit_type, country, category, credits_per_send) VALUES
  ('email', 'XX', 'default', 1),
  ('sms', 'XX', 'default', 1),
  ('line', 'XX', 'default', 1);

CREATE TABLE credit_packs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_type TEXT NOT NULL REFERENCES credit_types(credit_type),
  name        TEXT NOT NULL,
  credits     INTEGER NOT NULL CHECK (credits > 0),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE org_credit_overrides (
  org_id             UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  credit_type        TEXT NOT NULL REFERENCES credit_types(credit_type),
  allowance_per_seat INTEGER NOT NULL CHECK (allowance_per_seat >= 0),
  reason             TEXT NOT NULL,
  expires_at         TIMESTAMPTZ NOT NULL,
  set_by             TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, credit_type)
);

-- seat_price_cents 0 means the price has not been set yet. The seeded values below are not a price decision.
INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES
  ('seat_price_cents', '0', 'Price per seat per month in US cents. 0 means not set yet. Applies to new subscriptions.', 'migration', now()),
  ('annual_discount_months', '0', 'Months free on an annual plan, on seats only.', 'migration', now()),
  ('payment_grace_days', '14', 'Days after a failed payment before the workspace becomes read-only.', 'migration', now()),
  ('credit_alert_levels', '80,100', 'Percent of the monthly allowance used at which a person and the Org Admins are told, comma separated.', 'migration', now())
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key IN ('seat_price_cents', 'annual_discount_months', 'payment_grace_days', 'credit_alert_levels');
DROP TABLE IF EXISTS org_credit_overrides;
DROP TABLE IF EXISTS credit_packs;
DROP TABLE IF EXISTS credit_rates;
DROP TABLE IF EXISTS credit_types;
