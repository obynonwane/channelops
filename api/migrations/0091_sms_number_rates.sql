-- UP
-- Renting a dedicated SMS number is paid in credits from the team's shared SMS credits. Staff set the price of each
-- length in the credit rates (category number_3mo, number_6mo, number_12mo). The current prices are copied from the
-- seat plan's old reservation settings, so nothing is chosen here.
INSERT INTO credit_rates (credit_type, country, category, credits_per_send)
SELECT 'sms', 'XX', 'number_3mo', sms_reservation_cost_3mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_3mo > 0
UNION ALL
SELECT 'sms', 'XX', 'number_6mo', sms_reservation_cost_6mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_6mo > 0
UNION ALL
SELECT 'sms', 'XX', 'number_12mo', sms_reservation_cost_12mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_12mo > 0
ON CONFLICT DO NOTHING;

-- DOWN
DELETE FROM credit_rates WHERE credit_type = 'sms' AND country = 'XX' AND category IN ('number_3mo', 'number_6mo', 'number_12mo');
