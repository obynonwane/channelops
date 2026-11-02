-- UP
ALTER TABLE orgs ADD COLUMN onboarding_completed_at TIMESTAMPTZ;

-- All orgs that existed before this migration are considered already set up.
UPDATE orgs SET onboarding_completed_at = NOW() WHERE onboarding_completed_at IS NULL;

-- DOWN
ALTER TABLE orgs DROP COLUMN onboarding_completed_at;
