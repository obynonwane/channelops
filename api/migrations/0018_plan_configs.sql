-- UP

CREATE TABLE plan_configs (
  plan                TEXT PRIMARY KEY,
  max_channels        INTEGER NOT NULL DEFAULT 20,
  max_seats           INTEGER NOT NULL DEFAULT 3,
  max_spaces          INTEGER NOT NULL DEFAULT 1,
  features            JSONB NOT NULL DEFAULT '[]',
  monthly_price_cents INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO plan_configs (plan, max_channels, max_seats, max_spaces, features, monthly_price_cents) VALUES
  ('trial',      5,   3,   1, '["basic_send","test_send"]', 0),
  ('starter',   20,   3,   1, '["basic_send","test_send","api_access"]', 9900),
  ('pro',        75,  10,   3, '["basic_send","test_send","api_access","approval_workflow","multiple_spaces","branding"]', 19900),
  ('growth',   250,  25,  10, '["basic_send","test_send","api_access","approval_workflow","multiple_spaces","branding","white_label","crm_sync"]', 49900),
  ('scale',    750,  75,  -1, '["basic_send","test_send","api_access","approval_workflow","multiple_spaces","branding","white_label","crm_sync","sso","scim","agent_triggers"]', 79900),
  ('enterprise', -1,  -1,  -1, '["basic_send","test_send","api_access","approval_workflow","multiple_spaces","branding","white_label","crm_sync","sso","scim","agent_triggers","custom_domain","dedicated_infra"]', 0);

-- DOWN
DROP TABLE plan_configs;
