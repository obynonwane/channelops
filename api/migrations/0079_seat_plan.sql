-- UP
-- One seat-based plan. Channels, Spaces and seats are not capped (-1), every feature except the Enterprise ones is on, and
-- the credit blocks and reservation prices start from the Growth tier so existing readers keep working until the wallets
-- replace them. No column is dropped. Orgs keep their current plan value; the checkout in the next billing PR assigns 'seat'.
INSERT INTO plan_configs (
  plan, max_channels, max_seats, max_spaces, features, monthly_price_cents,
  max_email_contacts, email_monthly_cap, sms_credits_monthly, whatsapp_credits_monthly, line_credits_monthly,
  viber_credits_monthly, sms_reservation_cost_3mo, sms_reservation_cost_6mo, sms_reservation_cost_12mo, annual_discount_months
)
SELECT
  'seat', -1, -1, -1,
  '["basic_send", "test_send", "api_access", "approval_workflow", "multiple_spaces", "branding", "white_label", "crm_sync", "agent_triggers"]'::jsonb,
  monthly_price_cents, max_email_contacts, email_monthly_cap, sms_credits_monthly, whatsapp_credits_monthly,
  line_credits_monthly, viber_credits_monthly, sms_reservation_cost_3mo, sms_reservation_cost_6mo,
  sms_reservation_cost_12mo, annual_discount_months
FROM plan_configs
WHERE plan = 'growth'
ON CONFLICT (plan) DO NOTHING;

-- DOWN
-- Only valid before any org holds 'seat': the plan an org had before is not recorded, so orgs go back to 'starter'.
UPDATE orgs SET plan = 'starter' WHERE plan = 'seat';
DELETE FROM plan_configs WHERE plan = 'seat';
