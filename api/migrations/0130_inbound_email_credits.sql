-- UP
-- A received reply is stored whether or not the team has credits left (ADR 0037), so a wallet's top-up balance may go below zero.
-- The next purchase or gift settles it, because it adds to the same balance.
ALTER TABLE credit_wallets DROP CONSTRAINT credit_wallets_topup_balance_check;
ALTER TABLE credit_ledger DROP CONSTRAINT credit_ledger_balance_after_check;

INSERT INTO credit_rates (credit_type, country, category, credits_per_send)
VALUES ('email', 'XX', 'inbound', 1)
ON CONFLICT DO NOTHING;

-- DOWN
DELETE FROM credit_rates WHERE credit_type = 'email' AND country = 'XX' AND category = 'inbound';
ALTER TABLE credit_ledger ADD CONSTRAINT credit_ledger_balance_after_check CHECK (balance_after >= 0) NOT VALID;
ALTER TABLE credit_wallets ADD CONSTRAINT credit_wallets_topup_balance_check CHECK (topup_balance >= 0) NOT VALID;
