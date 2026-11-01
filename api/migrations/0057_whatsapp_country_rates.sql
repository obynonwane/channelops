-- UP
-- Credits per WhatsApp conversation, by country (ISO alpha-2) and category.
-- Rates sourced from Meta's published WhatsApp Business pricing (2024).
-- 1 credit = $0.01 USD.

CREATE TABLE wa_country_rates (
  country_code TEXT NOT NULL,
  category     TEXT NOT NULL,
  credits      INTEGER NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (country_code, category)
);

-- Marketing rates
INSERT INTO wa_country_rates (country_code, category, credits) VALUES
  ('AR', 'marketing',  5),
  ('AU', 'marketing',  9),
  ('AT', 'marketing', 14),
  ('BE', 'marketing', 15),
  ('BR', 'marketing',  5),
  ('CA', 'marketing',  3),
  ('CL', 'marketing',  5),
  ('CO', 'marketing',  3),
  ('EG', 'marketing',  3),
  ('FR', 'marketing', 16),
  ('DE', 'marketing', 14),
  ('GH', 'marketing',  4),
  ('IN', 'marketing',  2),
  ('ID', 'marketing',  2),
  ('IT', 'marketing',  8),
  ('JP', 'marketing',  8),
  ('KE', 'marketing',  4),
  ('MX', 'marketing',  4),
  ('MA', 'marketing',  4),
  ('NL', 'marketing', 15),
  ('NG', 'marketing',  2),
  ('PK', 'marketing',  2),
  ('PE', 'marketing',  4),
  ('PH', 'marketing',  2),
  ('PL', 'marketing',  2),
  ('PT', 'marketing',  8),
  ('RU', 'marketing',  8),
  ('SA', 'marketing',  4),
  ('ZA', 'marketing',  4),
  ('ES', 'marketing',  8),
  ('TZ', 'marketing',  4),
  ('TH', 'marketing',  3),
  ('TR', 'marketing',  3),
  ('AE', 'marketing',  4),
  ('GB', 'marketing',  8),
  ('US', 'marketing',  3),
  ('XX', 'marketing',  4);

-- Utility rates (~40-50% of marketing)
INSERT INTO wa_country_rates (country_code, category, credits) VALUES
  ('AR', 'utility',  3),
  ('AU', 'utility',  5),
  ('AT', 'utility',  6),
  ('BE', 'utility',  6),
  ('BR', 'utility',  3),
  ('CA', 'utility',  2),
  ('CL', 'utility',  3),
  ('CO', 'utility',  2),
  ('EG', 'utility',  2),
  ('FR', 'utility',  7),
  ('DE', 'utility',  6),
  ('GH', 'utility',  2),
  ('IN', 'utility',  1),
  ('ID', 'utility',  1),
  ('IT', 'utility',  3),
  ('JP', 'utility',  4),
  ('KE', 'utility',  2),
  ('MX', 'utility',  2),
  ('MA', 'utility',  2),
  ('NL', 'utility',  6),
  ('NG', 'utility',  1),
  ('PK', 'utility',  1),
  ('PE', 'utility',  2),
  ('PH', 'utility',  1),
  ('PL', 'utility',  1),
  ('PT', 'utility',  4),
  ('RU', 'utility',  3),
  ('SA', 'utility',  2),
  ('ZA', 'utility',  2),
  ('ES', 'utility',  4),
  ('TZ', 'utility',  2),
  ('TH', 'utility',  2),
  ('TR', 'utility',  1),
  ('AE', 'utility',  2),
  ('GB', 'utility',  3),
  ('US', 'utility',  1),
  ('XX', 'utility',  2);

-- Authentication rates (same as utility)
INSERT INTO wa_country_rates (country_code, category, credits) VALUES
  ('AR', 'authentication',  3),
  ('AU', 'authentication',  5),
  ('AT', 'authentication',  6),
  ('BE', 'authentication',  6),
  ('BR', 'authentication',  3),
  ('CA', 'authentication',  2),
  ('CL', 'authentication',  3),
  ('CO', 'authentication',  2),
  ('EG', 'authentication',  2),
  ('FR', 'authentication',  7),
  ('DE', 'authentication',  6),
  ('GH', 'authentication',  2),
  ('IN', 'authentication',  1),
  ('ID', 'authentication',  1),
  ('IT', 'authentication',  3),
  ('JP', 'authentication',  4),
  ('KE', 'authentication',  2),
  ('MX', 'authentication',  2),
  ('MA', 'authentication',  2),
  ('NL', 'authentication',  6),
  ('NG', 'authentication',  1),
  ('PK', 'authentication',  1),
  ('PE', 'authentication',  2),
  ('PH', 'authentication',  1),
  ('PL', 'authentication',  1),
  ('PT', 'authentication',  4),
  ('RU', 'authentication',  3),
  ('SA', 'authentication',  2),
  ('ZA', 'authentication',  2),
  ('ES', 'authentication',  4),
  ('TZ', 'authentication',  2),
  ('TH', 'authentication',  2),
  ('TR', 'authentication',  1),
  ('AE', 'authentication',  2),
  ('GB', 'authentication',  3),
  ('US', 'authentication',  1),
  ('XX', 'authentication',  2);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0057_whatsapp_country_rates', 'migration');

-- DOWN

DROP TABLE IF EXISTS wa_country_rates;
DELETE FROM schema_migrations WHERE version = '0057_whatsapp_country_rates';
