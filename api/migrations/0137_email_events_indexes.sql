-- NO TRANSACTION
-- UP
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS email_bounces_event_idx ON email_bounces (org_id, event_id) WHERE event_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS email_bounces_address_idx ON email_bounces (org_id, lower(email), created_at);

-- DOWN
DROP INDEX CONCURRENTLY IF EXISTS email_bounces_address_idx;
DROP INDEX CONCURRENTLY IF EXISTS email_bounces_event_idx;
