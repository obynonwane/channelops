-- UP
-- Who pays: the person who made the announcement or reminder, stored on the row so it can be changed later. Nothing is
-- dropped. The switch 'credits_enforced' is off until staff turn credits on in the admin app; while it is off no send
-- checks or spends credits. The old SMS, WhatsApp, Line and Viber balances are copied into each organisation's reserve
-- as top-up credits, with one ledger row each, so no balance is lost when credits are switched on.
ALTER TABLE announcements ADD COLUMN payer_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reminder_configs ADD COLUMN payer_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
UPDATE announcements SET payer_user_id = created_by;
UPDATE reminder_configs SET payer_user_id = created_by;

INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES
  ('credits_enforced', 'false', 'When true, every send spends credits from the payer''s wallet. When false, sends check and spend nothing.', 'migration', now());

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
      DO UPDATE SET topup_balance = credit_wallets.topup_balance + EXCLUDED.topup_balance
      RETURNING id, topup_balance INTO wallet_id, new_balance;
      INSERT INTO credit_ledger (org_id, wallet_id, credit_type, bucket, amount, balance_after, reason, reference)
      VALUES (r.org_id, wallet_id, v.credit_type, 'topup', r.balance, new_balance, 'gift', 'legacy_balance');
    END LOOP;
  END LOOP;
END $$;

-- DOWN
DELETE FROM credit_ledger WHERE reference = 'legacy_balance';
DELETE FROM credit_wallets w WHERE w.user_id IS NULL AND NOT EXISTS (SELECT 1 FROM credit_ledger l WHERE l.wallet_id = w.id);
DELETE FROM system_settings WHERE key = 'credits_enforced';
ALTER TABLE reminder_configs DROP COLUMN payer_user_id;
ALTER TABLE announcements DROP COLUMN payer_user_id;
