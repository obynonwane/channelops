-- UP
-- A received message the provider can never give us is recorded with its own reason instead of being retried for ever.
ALTER TABLE inbound_email_rejections DROP CONSTRAINT IF EXISTS inbound_email_rejections_reason_check;
ALTER TABLE inbound_email_rejections
  ADD CONSTRAINT inbound_email_rejections_reason_check
  CHECK (reason IN ('unknown_address', 'deleted_thread', 'too_large', 'signature', 'spam', 'unreadable'));

-- DOWN
DELETE FROM inbound_email_rejections WHERE reason = 'unreadable';
ALTER TABLE inbound_email_rejections DROP CONSTRAINT IF EXISTS inbound_email_rejections_reason_check;
ALTER TABLE inbound_email_rejections
  ADD CONSTRAINT inbound_email_rejections_reason_check
  CHECK (reason IN ('unknown_address', 'deleted_thread', 'too_large', 'signature', 'spam'));
