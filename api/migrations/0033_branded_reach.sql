-- UP
CREATE TABLE branded_reach_subscriptions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                 UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  is_active              BOOLEAN NOT NULL DEFAULT false,
  activated_at           TIMESTAMPTZ,
  -- Dedicated phone numbers
  dedicated_whatsapp_number TEXT,
  dedicated_sms_number      TEXT,
  -- Alphanumeric sender ID for non-US SMS (max 11 chars, letters/digits only)
  alpha_sender_id           TEXT,
  alpha_sender_approved     BOOLEAN NOT NULL DEFAULT false,
  -- Custom Telegram bot username
  telegram_bot_username     TEXT,
  -- Verified identity
  whatsapp_verified         BOOLEAN NOT NULL DEFAULT false,
  -- Email branding
  show_brand_in_email       BOOLEAN NOT NULL DEFAULT true,
  show_logo_in_email        BOOLEAN NOT NULL DEFAULT true,
  custom_email_footer       TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT branded_reach_subscriptions_org_id_unique UNIQUE (org_id)
);

INSERT INTO schema_migrations (version, applied_by) VALUES ('0033_branded_reach', 'migration');

-- DOWN
DROP TABLE IF EXISTS branded_reach_subscriptions;
DELETE FROM schema_migrations WHERE version = '0033_branded_reach';
