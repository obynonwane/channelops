-- UP
ALTER TABLE delivery_log ADD COLUMN delivered_at TIMESTAMPTZ;
ALTER TABLE delivery_log ADD COLUMN read_at TIMESTAMPTZ;

UPDATE orgs
SET trial_ends_at = now() + make_interval(days => COALESCE(trial_days_remaining_at_pause, 14)),
    trial_paused_at = NULL,
    trial_paused_reason = NULL,
    trial_days_remaining_at_pause = NULL
WHERE trial_paused_reason = 'whatsapp_approval_pending';

-- DOWN
ALTER TABLE delivery_log DROP COLUMN IF EXISTS read_at;
ALTER TABLE delivery_log DROP COLUMN IF EXISTS delivered_at;
