-- UP

-- Partner preferred channel + designated contact verification
ALTER TABLE partners ADD COLUMN IF NOT EXISTS preferred_channel_id UUID REFERENCES channels(id) ON DELETE SET NULL;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS contact_verified_at TIMESTAMPTZ;
ALTER TABLE partners ADD COLUMN IF NOT EXISTS contact_verification_sent_at TIMESTAMPTZ;

-- Invite decline tracking
ALTER TABLE org_invites ADD COLUMN IF NOT EXISTS declined_at TIMESTAMPTZ;
ALTER TABLE org_invites ADD COLUMN IF NOT EXISTS decline_reason TEXT;

-- Trial days remaining at pause (for resuming trial after platform approval)
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS trial_days_remaining_at_pause INT;

-- DOWN

ALTER TABLE partners DROP COLUMN IF EXISTS preferred_channel_id;
ALTER TABLE partners DROP COLUMN IF EXISTS contact_verified_at;
ALTER TABLE partners DROP COLUMN IF EXISTS contact_verification_sent_at;

ALTER TABLE org_invites DROP COLUMN IF EXISTS declined_at;
ALTER TABLE org_invites DROP COLUMN IF EXISTS decline_reason;

ALTER TABLE orgs DROP COLUMN IF EXISTS trial_days_remaining_at_pause;
