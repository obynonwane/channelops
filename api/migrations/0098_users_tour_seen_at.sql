-- UP
ALTER TABLE users ADD COLUMN tour_seen_at TIMESTAMPTZ;
UPDATE users SET tour_seen_at = now();

-- DOWN
ALTER TABLE users DROP COLUMN tour_seen_at;
