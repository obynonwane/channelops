-- UP
-- One wallet per person and credit type, and one reserve (user_id NULL) per organisation and credit type.
-- A wallet holds two buckets: the monthly allowance (expires) and top-ups (never expire).
-- Every change to a balance is a row in credit_ledger. A balance can never go below zero.
CREATE TABLE credit_wallets (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                 UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id                UUID REFERENCES users(id) ON DELETE CASCADE,
  credit_type            TEXT NOT NULL CHECK (credit_type IN ('email', 'sms', 'whatsapp', 'line', 'viber', 'ai')),
  allowance_balance      INTEGER NOT NULL DEFAULT 0 CHECK (allowance_balance >= 0),
  topup_balance          INTEGER NOT NULL DEFAULT 0 CHECK (topup_balance >= 0),
  allowance_period_start TIMESTAMPTZ,
  allowance_period_end   TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR allowance_balance = 0)
);

CREATE UNIQUE INDEX credit_wallets_person_uq ON credit_wallets (org_id, user_id, credit_type) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX credit_wallets_reserve_uq ON credit_wallets (org_id, credit_type) WHERE user_id IS NULL;
CREATE INDEX credit_wallets_period_end_idx ON credit_wallets (allowance_period_end) WHERE allowance_period_end IS NOT NULL;

CREATE TABLE credit_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  wallet_id     UUID NOT NULL REFERENCES credit_wallets(id) ON DELETE CASCADE,
  credit_type   TEXT NOT NULL,
  bucket        TEXT NOT NULL CHECK (bucket IN ('allowance', 'topup')),
  amount        INTEGER NOT NULL CHECK (amount <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reason        TEXT NOT NULL CHECK (reason IN (
    'allowance_reset', 'allowance_expiry', 'purchase', 'spend', 'refund',
    'transfer_in', 'transfer_out', 'gift', 'seat_removed', 'hold', 'hold_release'
  )),
  reference     TEXT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX credit_ledger_org_created_idx ON credit_ledger (org_id, created_at);
CREATE INDEX credit_ledger_wallet_created_idx ON credit_ledger (wallet_id, created_at);
CREATE INDEX credit_ledger_reference_idx ON credit_ledger (org_id, credit_type, reference) WHERE reference IS NOT NULL;

-- Ledger rows are never edited. Deleting an organisation still removes them through the foreign key.
CREATE FUNCTION credit_ledger_no_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'credit_ledger rows cannot be changed';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_ledger_no_update BEFORE UPDATE ON credit_ledger
  FOR EACH ROW EXECUTE FUNCTION credit_ledger_no_update();

-- Copy each organisation's existing balance into its reserve as top-up credits. The old account tables stay in place.
INSERT INTO credit_wallets (org_id, user_id, credit_type, topup_balance)
SELECT org_id, NULL::uuid, 'sms', balance FROM sms_credit_accounts WHERE balance > 0
UNION ALL SELECT org_id, NULL::uuid, 'whatsapp', balance FROM wa_credit_accounts WHERE balance > 0
UNION ALL SELECT org_id, NULL::uuid, 'line', balance FROM line_credit_accounts WHERE balance > 0
UNION ALL SELECT org_id, NULL::uuid, 'viber', balance FROM viber_credit_accounts WHERE balance > 0;

INSERT INTO credit_ledger (org_id, wallet_id, credit_type, bucket, amount, balance_after, reason, reference)
SELECT org_id, id, credit_type, 'topup', topup_balance, topup_balance, 'purchase', 'migrated-from-' || credit_type || '-account'
FROM credit_wallets WHERE user_id IS NULL AND topup_balance > 0;

-- DOWN
DROP TRIGGER IF EXISTS credit_ledger_no_update ON credit_ledger;
DROP FUNCTION IF EXISTS credit_ledger_no_update();
DROP TABLE IF EXISTS credit_ledger;
DROP TABLE IF EXISTS credit_wallets;
