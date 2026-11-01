-- UP

CREATE TABLE billing_transactions (
  id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID         NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  plan         TEXT         NOT NULL,
  period       TEXT         NOT NULL DEFAULT 'monthly',
  amount_cents INTEGER      NOT NULL,
  status       TEXT         NOT NULL DEFAULT 'paid',
  sim_subscription_id TEXT,
  period_start TIMESTAMPTZ  NOT NULL,
  period_end   TIMESTAMPTZ  NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX billing_transactions_org_idx ON billing_transactions(org_id, created_at DESC);

-- DOWN

DROP TABLE IF EXISTS billing_transactions;
