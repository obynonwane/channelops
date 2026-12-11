-- UP
-- An admin buys a credit pack with a card. The invoice records the payment; this table records what the payment buys and
-- where it goes (one person's wallet, or the shared reserve when user_id is null). Credits are added when the payment is confirmed.
ALTER TABLE invoices DROP CONSTRAINT invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('signup', 'seat_added', 'renewal', 'pack'));
ALTER TABLE invoices DROP CONSTRAINT invoices_interval_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_interval_check CHECK (interval IN ('month', 'year', 'once'));

CREATE TABLE pack_purchases (
  invoice_id  UUID PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  pack_id     UUID REFERENCES credit_packs(id) ON DELETE SET NULL,
  credit_type TEXT NOT NULL,
  credits     INTEGER NOT NULL CHECK (credits > 0),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  bought_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  to_reserve  BOOLEAN NOT NULL
);
CREATE INDEX pack_purchases_org_idx ON pack_purchases (org_id);

-- DOWN
DROP TABLE IF EXISTS pack_purchases;
DELETE FROM invoices WHERE kind = 'pack';
ALTER TABLE invoices DROP CONSTRAINT invoices_interval_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_interval_check CHECK (interval IN ('month', 'year'));
ALTER TABLE invoices DROP CONSTRAINT invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('signup', 'seat_added', 'renewal'));
