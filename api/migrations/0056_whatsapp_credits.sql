-- UP

CREATE TABLE wa_credit_accounts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  balance    INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

CREATE TABLE wa_credit_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description   TEXT NOT NULL,
  reference_id  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX wa_credit_txn_org_idx     ON wa_credit_transactions (org_id);
CREATE INDEX wa_credit_txn_created_idx ON wa_credit_transactions (created_at);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0056_whatsapp_credits', 'migration');

-- DOWN

DROP TABLE IF EXISTS wa_credit_transactions;
DROP TABLE IF EXISTS wa_credit_accounts;
DELETE FROM schema_migrations WHERE version = '0056_whatsapp_credits';
