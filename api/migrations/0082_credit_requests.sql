-- UP
-- A person with an empty wallet asks for credits; an Org Owner or Org Admin approves (moving credits from the reserve),
-- approves a different amount, or declines.
CREATE TABLE credit_requests (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  requester_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credit_type       TEXT NOT NULL CHECK (credit_type IN ('email', 'sms', 'whatsapp', 'line', 'viber', 'ai')),
  amount            INTEGER NOT NULL CHECK (amount > 0),
  note              TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  approved_amount   INTEGER CHECK (approved_amount IS NULL OR approved_amount > 0),
  decided_by        UUID,
  decided_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX credit_requests_org_status_idx ON credit_requests (org_id, status, created_at DESC);
CREATE INDEX credit_requests_requester_idx ON credit_requests (requester_user_id);

-- Admins who already saved notification preferences get the new event on, as the page says it is on by default.
UPDATE notification_preferences
   SET email_on = email_on || '["credit_request"]'::jsonb
 WHERE NOT (email_on ? 'credit_request');
ALTER TABLE notification_preferences
  ALTER COLUMN email_on SET DEFAULT '["send_failed", "channel_disconnected", "credit_request"]'::jsonb;

-- DOWN
ALTER TABLE notification_preferences
  ALTER COLUMN email_on SET DEFAULT '["send_failed", "channel_disconnected"]'::jsonb;
UPDATE notification_preferences SET email_on = email_on - 'credit_request';
DROP TABLE IF EXISTS credit_requests;
