-- UP
-- Set per-tier email send quotas. Economics: ~15% of MRR at $1.50/1,000 Resend cost.
-- Starter $99 → 10k, Pro $169 → 15k, Growth $299 → 30k, Scale $799 → 75k.
-- Overage billed at $2.50/1,000 (67% margin over cost).
UPDATE plan_configs SET email_monthly_cap = 10000 WHERE plan = 'starter';
UPDATE plan_configs SET email_monthly_cap = 15000 WHERE plan = 'pro';
UPDATE plan_configs SET email_monthly_cap = 30000 WHERE plan = 'growth';
UPDATE plan_configs SET email_monthly_cap = 75000 WHERE plan = 'scale';
UPDATE plan_configs SET email_monthly_cap = 2147483647 WHERE plan = 'enterprise';
UPDATE plan_configs SET email_monthly_cap = 500 WHERE plan = 'trial';

-- DOWN
UPDATE plan_configs SET email_monthly_cap = 5000;
