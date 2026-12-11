-- UP
-- A customer who cancels keeps what they paid for: renewal stops, and the subscription ends when the period does.
ALTER TABLE subscriptions ADD COLUMN cancel_at_period_end BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE subscriptions DROP COLUMN IF EXISTS cancel_at_period_end;
