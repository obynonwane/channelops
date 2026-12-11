-- UP
-- Rental prices are credit rates in the categories number_3mo, number_6mo and number_12mo, copied from the seat plan's
-- sms_reservation_cost_* columns.
INSERT INTO credit_rates (credit_type, country, category, credits_per_send)
SELECT 'sms', 'XX', 'number_3mo', sms_reservation_cost_3mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_3mo > 0
UNION ALL
SELECT 'sms', 'XX', 'number_6mo', sms_reservation_cost_6mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_6mo > 0
UNION ALL
SELECT 'sms', 'XX', 'number_12mo', sms_reservation_cost_12mo FROM plan_configs WHERE plan = 'seat' AND sms_reservation_cost_12mo > 0
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX sms_numbers_one_active_per_org ON sms_numbers(org_id) WHERE status = 'active';

-- DOWN
DROP INDEX sms_numbers_one_active_per_org;
DELETE FROM credit_rates WHERE credit_type = 'sms' AND country = 'XX' AND category IN ('number_3mo', 'number_6mo', 'number_12mo');
