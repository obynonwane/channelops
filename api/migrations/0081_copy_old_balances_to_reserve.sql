-- UP
-- Copies each organisation's old SMS, WhatsApp, Line and Viber balance into its reserve as top-up credits, with one
-- ledger row each, so no balance is lost when staff switch credits on. The old tables are left in place and keep
-- working while the switch is off; credits spent from them after this migration are not taken off the reserve.
DO $$
DECLARE
  v RECORD;
  r RECORD;
  wallet_id UUID;
  new_balance INTEGER;
BEGIN
  FOR v IN SELECT * FROM (VALUES
    ('sms', 'sms_credit_accounts'), ('whatsapp', 'wa_credit_accounts'),
    ('line', 'line_credit_accounts'), ('viber', 'viber_credit_accounts')
  ) AS t(credit_type, table_name) LOOP
    FOR r IN EXECUTE format('SELECT org_id, balance FROM %I WHERE balance > 0', v.table_name) LOOP
      INSERT INTO credit_wallets (org_id, user_id, credit_type, topup_balance)
      VALUES (r.org_id, NULL, v.credit_type, r.balance)
      ON CONFLICT (org_id, credit_type) WHERE user_id IS NULL
      DO UPDATE SET topup_balance = credit_wallets.topup_balance + EXCLUDED.topup_balance, updated_at = now()
      RETURNING id, topup_balance INTO wallet_id, new_balance;
      INSERT INTO credit_ledger (org_id, wallet_id, credit_type, bucket, amount, balance_after, reason, reference)
      VALUES (r.org_id, wallet_id, v.credit_type, 'topup', r.balance, new_balance, 'gift', 'legacy_balance');
    END LOOP;
  END LOOP;
END $$;

-- DOWN
UPDATE credit_wallets w
SET topup_balance = GREATEST(0, w.topup_balance - l.total), updated_at = now()
FROM (
  SELECT wallet_id, sum(amount) AS total FROM credit_ledger WHERE reference = 'legacy_balance' GROUP BY wallet_id
) l
WHERE w.id = l.wallet_id;
DELETE FROM credit_ledger WHERE reference = 'legacy_balance';
DELETE FROM credit_wallets w
WHERE w.user_id IS NULL AND w.topup_balance = 0 AND w.allowance_balance = 0
  AND NOT EXISTS (SELECT 1 FROM credit_ledger l WHERE l.wallet_id = w.id);
