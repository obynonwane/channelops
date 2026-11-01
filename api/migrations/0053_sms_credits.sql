-- UP

CREATE TABLE sms_credit_accounts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  balance     INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(org_id)
);

CREATE TABLE sms_credit_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  amount        INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description   TEXT NOT NULL,
  reference_id  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sms_numbers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  twilio_number_sid  TEXT NOT NULL,
  phone_number       TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active',
  provisioned_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at         TIMESTAMPTZ NOT NULL,
  released_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX sms_credit_txn_org_idx     ON sms_credit_transactions(org_id);
CREATE INDEX sms_credit_txn_created_idx ON sms_credit_transactions(created_at);
CREATE INDEX sms_numbers_org_idx        ON sms_numbers(org_id);
CREATE INDEX sms_numbers_expires_idx    ON sms_numbers(expires_at) WHERE status = 'active';

INSERT INTO schema_migrations(version, applied_by) VALUES ('0053_sms_credits', 'migration');

-- DOWN

DROP TABLE IF EXISTS sms_numbers;
DROP TABLE IF EXISTS sms_credit_transactions;
DROP TABLE IF EXISTS sms_credit_accounts;
DELETE FROM schema_migrations WHERE version = '0053_sms_credits';
