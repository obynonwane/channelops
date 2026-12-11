-- UP
-- ChannelOps owns the subscription (ADR 0021). A payment provider only takes payments; nothing here names one.
-- billing_customers: the customer and saved payment method an organisation has with one provider.
CREATE TABLE billing_customers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider     TEXT NOT NULL,
  customer_ref TEXT NOT NULL,
  method_ref   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, provider)
);

-- subscriptions: one per organisation. anchor_day is the day of the month the first period started on, so a short month
-- does not move the billing day for good. unit_price_cents is the price of one seat for one interval, kept from when the
-- subscription was created, so a later change of the staff price does not change it.
CREATE TABLE subscriptions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL UNIQUE REFERENCES orgs(id) ON DELETE CASCADE,
  provider         TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'canceled')),
  interval         TEXT NOT NULL CHECK (interval IN ('month', 'year')),
  seats            INTEGER NOT NULL CHECK (seats > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  anchor_day       INTEGER NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  period_start     TIMESTAMPTZ NOT NULL,
  period_end       TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- invoices: every amount we asked a provider to take. reference is ours and is what the provider is given.
CREATE TABLE invoices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id              UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subscription_id     UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  provider            TEXT NOT NULL,
  reference           TEXT NOT NULL UNIQUE,
  kind                TEXT NOT NULL CHECK (kind IN ('signup', 'seat_added', 'renewal')),
  interval            TEXT NOT NULL CHECK (interval IN ('month', 'year')),
  seats               INTEGER NOT NULL CHECK (seats > 0),
  unit_price_cents    INTEGER NOT NULL CHECK (unit_price_cents > 0),
  amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
  status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'failed', 'refunded')),
  provider_payment_id TEXT,
  failure_reason      TEXT,
  period_start        TIMESTAMPTZ NOT NULL,
  period_end          TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at             TIMESTAMPTZ
);
CREATE INDEX invoices_org_created_idx ON invoices (org_id, created_at DESC);

-- billing_method_updates: the reference given to a provider for a payment method update, so the webhook that follows can
-- be matched to the organisation.
CREATE TABLE billing_method_updates (
  reference  TEXT PRIMARY KEY,
  org_id     UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  provider   TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- billing_events: a webhook event is handled once, whatever number of times the provider sends it.
CREATE TABLE billing_events (
  provider    TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- The provider new checkouts use. Empty until staff choose one.
INSERT INTO system_settings (key, value, description)
VALUES ('active_payment_provider', '', 'The payment provider new checkouts use. Empty means none is chosen yet.')
ON CONFLICT (key) DO NOTHING;

-- DOWN
DELETE FROM system_settings WHERE key = 'active_payment_provider';
DROP TABLE IF EXISTS billing_events;
DROP TABLE IF EXISTS billing_method_updates;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS subscriptions;
DROP TABLE IF EXISTS billing_customers;
