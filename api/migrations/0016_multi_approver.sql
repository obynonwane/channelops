-- UP

-- Per-space approval configuration
ALTER TABLE spaces
  ADD COLUMN approval_quorum INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN approval_designated TEXT;
  -- approval_designated: JSON array of user IDs, null = any admin

-- Individual approval votes for multi-approver flow
CREATE TABLE approval_votes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  approver_id     UUID NOT NULL REFERENCES users(id),
  vote            TEXT NOT NULL,  -- 'approved' | 'rejected'
  note            TEXT,
  voted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(announcement_id, approver_id)
);
CREATE INDEX approval_votes_ann_idx ON approval_votes(announcement_id);

-- Urgent flag + escalation config on announcements
ALTER TABLE announcements
  ADD COLUMN urgent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN escalation_timeout_hours INTEGER,
  ADD COLUMN escalation_action TEXT DEFAULT 'expire';
  -- escalation_action: 'expire' | 'auto_approve' | 'escalate'

-- DOWN
ALTER TABLE announcements DROP COLUMN escalation_action;
ALTER TABLE announcements DROP COLUMN escalation_timeout_hours;
ALTER TABLE announcements DROP COLUMN urgent;
DROP TABLE approval_votes;
ALTER TABLE spaces DROP COLUMN approval_designated;
ALTER TABLE spaces DROP COLUMN approval_quorum;
