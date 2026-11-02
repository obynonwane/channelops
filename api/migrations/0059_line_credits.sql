-- UP

CREATE TABLE line_credit_accounts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  balance     INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

CREATE TABLE line_credit_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,       -- 'purchase' | 'debit' | 'refund'
  amount        INTEGER NOT NULL,    -- positive = credit, negative = debit
  balance_after INTEGER NOT NULL,
  description   TEXT NOT NULL,
  reference_id  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tracks messages sent per org per calendar month (YYYY-MM) for free-quota enforcement
CREATE TABLE line_monthly_usage (
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  year_month    TEXT NOT NULL,       -- e.g. '2026-11'
  messages_sent INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, year_month)
);

CREATE INDEX line_credit_txn_org_idx     ON line_credit_transactions (org_id);
CREATE INDEX line_credit_txn_created_idx ON line_credit_transactions (created_at);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0059_line_credits', 'migration');

-- DOWN

DROP TABLE IF EXISTS line_monthly_usage;
DROP TABLE IF EXISTS line_credit_transactions;
DROP TABLE IF EXISTS line_credit_accounts;

DELETE FROM schema_migrations WHERE version = '0059_line_credits';
