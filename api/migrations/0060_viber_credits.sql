-- UP

CREATE TABLE viber_credit_accounts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  balance     INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id)
);

CREATE TABLE viber_credit_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,       -- 'purchase' | 'debit' | 'refund'
  amount        INTEGER NOT NULL,    -- positive = credit, negative = debit
  balance_after INTEGER NOT NULL,
  description   TEXT NOT NULL,
  reference_id  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-message rates by country and category
CREATE TABLE viber_country_rates (
  country_code TEXT NOT NULL,        -- ISO alpha-2, 'XX' = default
  category     TEXT NOT NULL,        -- 'promotional' | 'transactional'
  credits      INTEGER NOT NULL,     -- credits per message (1 credit = $0.01)
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (country_code, category)
);

CREATE INDEX viber_credit_txn_org_idx     ON viber_credit_transactions (org_id);
CREATE INDEX viber_credit_txn_created_idx ON viber_credit_transactions (created_at);

-- Store AI-suggested category on variants; track debits on delivery_log
ALTER TABLE variants      ADD COLUMN viber_category       TEXT;
ALTER TABLE delivery_log  ADD COLUMN viber_credits_charged INTEGER;

-- Seed country rates (1 credit = $0.01, rates reflect approximate Viber Business API pricing)
INSERT INTO viber_country_rates (country_code, category, credits) VALUES
-- Promotional
('UA', 'promotional', 5), ('RU', 'promotional', 7), ('BY', 'promotional', 5),
('GR', 'promotional', 7), ('RS', 'promotional', 5), ('HR', 'promotional', 6),
('BG', 'promotional', 6), ('IL', 'promotional', 7), ('SA', 'promotional', 6),
('AE', 'promotional', 6), ('JO', 'promotional', 5), ('IQ', 'promotional', 5),
('PH', 'promotional', 3), ('MM', 'promotional', 3), ('KH', 'promotional', 3),
('DE', 'promotional', 8), ('FR', 'promotional', 8), ('GB', 'promotional', 7),
('AT', 'promotional', 7), ('TR', 'promotional', 4), ('KZ', 'promotional', 5),
('GE', 'promotional', 4), ('AM', 'promotional', 4), ('AZ', 'promotional', 4),
('MD', 'promotional', 4), ('MK', 'promotional', 5), ('BA', 'promotional', 5),
('AL', 'promotional', 5), ('ME', 'promotional', 5),
('XX', 'promotional', 6),
-- Transactional
('UA', 'transactional', 3), ('RU', 'transactional', 5), ('BY', 'transactional', 3),
('GR', 'transactional', 5), ('RS', 'transactional', 3), ('HR', 'transactional', 4),
('BG', 'transactional', 4), ('IL', 'transactional', 5), ('SA', 'transactional', 4),
('AE', 'transactional', 4), ('JO', 'transactional', 3), ('IQ', 'transactional', 3),
('PH', 'transactional', 2), ('MM', 'transactional', 2), ('KH', 'transactional', 2),
('DE', 'transactional', 6), ('FR', 'transactional', 6), ('GB', 'transactional', 5),
('AT', 'transactional', 5), ('TR', 'transactional', 3), ('KZ', 'transactional', 3),
('GE', 'transactional', 3), ('AM', 'transactional', 3), ('AZ', 'transactional', 3),
('MD', 'transactional', 3), ('MK', 'transactional', 3), ('BA', 'transactional', 3),
('AL', 'transactional', 3), ('ME', 'transactional', 3),
('XX', 'transactional', 4);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0060_viber_credits', 'migration');

-- DOWN

ALTER TABLE delivery_log  DROP COLUMN IF EXISTS viber_credits_charged;
ALTER TABLE variants      DROP COLUMN IF EXISTS viber_category;
DROP TABLE IF EXISTS viber_country_rates;
DROP TABLE IF EXISTS viber_credit_transactions;
DROP TABLE IF EXISTS viber_credit_accounts;

DELETE FROM schema_migrations WHERE version = '0060_viber_credits';
