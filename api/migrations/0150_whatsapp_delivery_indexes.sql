-- NO TRANSACTION
-- UP
CREATE INDEX CONCURRENTLY IF NOT EXISTS delivery_log_message_id_idx ON delivery_log (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS delivery_log_waiting_idx ON delivery_log (channel_id) WHERE status = 'waiting';

-- DOWN
DROP INDEX CONCURRENTLY IF EXISTS delivery_log_waiting_idx;
DROP INDEX CONCURRENTLY IF EXISTS delivery_log_message_id_idx;
