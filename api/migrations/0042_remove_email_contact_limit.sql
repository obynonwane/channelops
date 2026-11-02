-- UP
-- Email contact count is no longer a plan limit. The monthly send cap (email_monthly_cap)
-- is the only email gate. Set all rows to -1 (unlimited) so the column is inert.
UPDATE plan_configs SET max_email_contacts = -1;

-- DOWN
-- Restore original values per tier (approximate; exact values are in git history).
UPDATE plan_configs SET max_email_contacts = 500   WHERE plan IN ('trial', 'starter');
UPDATE plan_configs SET max_email_contacts = 2000  WHERE plan = 'pro';
UPDATE plan_configs SET max_email_contacts = 10000 WHERE plan = 'growth';
UPDATE plan_configs SET max_email_contacts = 50000 WHERE plan = 'scale';
UPDATE plan_configs SET max_email_contacts = -1    WHERE plan = 'enterprise';
