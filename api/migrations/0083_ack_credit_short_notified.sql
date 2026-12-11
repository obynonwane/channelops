-- UP
-- Set when the payer was told that an overdue-confirmation nudge could not be sent for lack of credits, so the
-- 30-minute poll does not send the same notice again. Cleared when a nudge goes out.
ALTER TABLE announcement_acks ADD COLUMN credit_short_notified_at TIMESTAMPTZ;

-- DOWN
ALTER TABLE announcement_acks DROP COLUMN IF EXISTS credit_short_notified_at;
