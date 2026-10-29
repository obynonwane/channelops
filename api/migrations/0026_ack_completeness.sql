-- UP

-- Track how many follow-up nudges have been sent per ack (to enforce max_follow_ups)
ALTER TABLE announcement_acks ADD COLUMN IF NOT EXISTS nudge_count INT NOT NULL DEFAULT 0;

-- Per-announcement cap on how many follow-up nudges to send (default 3)
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS max_ack_follow_ups INT NOT NULL DEFAULT 3;

INSERT INTO schema_migrations (version, applied_by) VALUES ('0026_ack_completeness', 'migration');

-- DOWN

ALTER TABLE announcements DROP COLUMN IF EXISTS max_ack_follow_ups;
ALTER TABLE announcement_acks DROP COLUMN IF EXISTS nudge_count;
DELETE FROM schema_migrations WHERE version = '0026_ack_completeness';
