-- UP
-- Apply only when no running image selects these columns.
ALTER TABLE orgs
  DROP COLUMN IF EXISTS whatsapp_msgs_this_month,
  DROP COLUMN IF EXISTS sms_msgs_this_month,
  DROP COLUMN IF EXISTS email_msgs_this_month,
  DROP COLUMN IF EXISTS ai_classifications_this_month,
  DROP COLUMN IF EXISTS usage_reset_at,
  DROP COLUMN IF EXISTS plan_override_email_contacts,
  DROP COLUMN IF EXISTS plan_override_email_monthly_cap,
  DROP COLUMN IF EXISTS stripe_customer_id,
  DROP COLUMN IF EXISTS stripe_subscription_id,
  DROP COLUMN IF EXISTS stripe_subscription_status;

-- DOWN
-- Restores the columns with their defaults; the values are not restored.
ALTER TABLE orgs
  ADD COLUMN whatsapp_msgs_this_month integer NOT NULL DEFAULT 0,
  ADD COLUMN sms_msgs_this_month integer NOT NULL DEFAULT 0,
  ADD COLUMN email_msgs_this_month integer NOT NULL DEFAULT 0,
  ADD COLUMN ai_classifications_this_month integer NOT NULL DEFAULT 0,
  ADD COLUMN usage_reset_at timestamptz NOT NULL DEFAULT date_trunc('month', now()),
  ADD COLUMN plan_override_email_contacts integer,
  ADD COLUMN plan_override_email_monthly_cap integer,
  ADD COLUMN stripe_customer_id text,
  ADD COLUMN stripe_subscription_id text,
  ADD COLUMN stripe_subscription_status text,
  ADD CONSTRAINT orgs_stripe_customer_id_key UNIQUE (stripe_customer_id),
  ADD CONSTRAINT orgs_stripe_subscription_id_key UNIQUE (stripe_subscription_id);
