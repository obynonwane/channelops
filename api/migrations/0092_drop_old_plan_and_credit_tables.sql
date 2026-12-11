-- UP
-- The seat plan keeps its prices, allowances and credits in system settings, credit_rates and the wallets, so the old
-- per-plan table and the per-type balances are no longer read. The old columns on orgs are dropped in a later migration,
-- once no running image selects them.
DROP TABLE billing_transactions;
DROP TABLE line_monthly_usage;
DROP TABLE sms_credit_transactions;
DROP TABLE sms_credit_accounts;
DROP TABLE wa_credit_transactions;
DROP TABLE wa_credit_accounts;
DROP TABLE line_credit_transactions;
DROP TABLE line_credit_accounts;
DROP TABLE viber_credit_transactions;
DROP TABLE viber_credit_accounts;
DROP TABLE wa_country_rates;
DROP TABLE viber_country_rates;
DROP TABLE plan_configs;

-- DOWN
-- Restores the structure only. The tables come back empty: the seeded plan_configs rows and the WhatsApp and Viber country
-- rates are not re-inserted, so rolling back further than this needs a database restore.
CREATE TABLE billing_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    plan text NOT NULL,
    period text DEFAULT 'monthly'::text NOT NULL,
    amount_cents integer NOT NULL,
    status text DEFAULT 'paid'::text NOT NULL,
    sim_subscription_id text,
    period_start timestamp with time zone NOT NULL,
    period_end timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE line_credit_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    balance integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE line_credit_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    type text NOT NULL,
    amount integer NOT NULL,
    balance_after integer NOT NULL,
    description text NOT NULL,
    reference_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE line_monthly_usage (
    org_id uuid NOT NULL,
    year_month text NOT NULL,
    messages_sent integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE plan_configs (
    plan text NOT NULL,
    max_channels integer DEFAULT 20 NOT NULL,
    max_seats integer DEFAULT 3 NOT NULL,
    max_spaces integer DEFAULT 1 NOT NULL,
    features jsonb DEFAULT '[]'::jsonb NOT NULL,
    monthly_price_cents integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    max_email_contacts integer DEFAULT 5000 NOT NULL,
    email_monthly_cap integer DEFAULT 10000 NOT NULL,
    sms_credits_monthly integer DEFAULT 500 NOT NULL,
    whatsapp_credits_monthly integer DEFAULT 500 NOT NULL,
    line_credits_monthly integer DEFAULT 500 NOT NULL,
    viber_credits_monthly integer DEFAULT 500 NOT NULL,
    sms_reservation_cost_3mo integer DEFAULT 45 NOT NULL,
    sms_reservation_cost_6mo integer DEFAULT 80 NOT NULL,
    sms_reservation_cost_12mo integer DEFAULT 150 NOT NULL,
    annual_discount_months integer DEFAULT 10 NOT NULL
);
CREATE TABLE sms_credit_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    balance integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE sms_credit_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    type text NOT NULL,
    amount integer NOT NULL,
    balance_after integer NOT NULL,
    description text NOT NULL,
    reference_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE viber_country_rates (
    country_code text NOT NULL,
    category text NOT NULL,
    credits integer NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE viber_credit_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    balance integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE viber_credit_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    type text NOT NULL,
    amount integer NOT NULL,
    balance_after integer NOT NULL,
    description text NOT NULL,
    reference_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE wa_country_rates (
    country_code text NOT NULL,
    category text NOT NULL,
    credits integer NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE wa_credit_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    balance integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE wa_credit_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    type text NOT NULL,
    amount integer NOT NULL,
    balance_after integer NOT NULL,
    description text NOT NULL,
    reference_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE billing_transactions
    ADD CONSTRAINT billing_transactions_pkey PRIMARY KEY (id);
ALTER TABLE line_credit_accounts
    ADD CONSTRAINT line_credit_accounts_org_id_key UNIQUE (org_id);
ALTER TABLE line_credit_accounts
    ADD CONSTRAINT line_credit_accounts_pkey PRIMARY KEY (id);
ALTER TABLE line_credit_transactions
    ADD CONSTRAINT line_credit_transactions_pkey PRIMARY KEY (id);
ALTER TABLE line_monthly_usage
    ADD CONSTRAINT line_monthly_usage_pkey PRIMARY KEY (org_id, year_month);
ALTER TABLE plan_configs
    ADD CONSTRAINT plan_configs_pkey PRIMARY KEY (plan);
ALTER TABLE sms_credit_accounts
    ADD CONSTRAINT sms_credit_accounts_org_id_key UNIQUE (org_id);
ALTER TABLE sms_credit_accounts
    ADD CONSTRAINT sms_credit_accounts_pkey PRIMARY KEY (id);
ALTER TABLE sms_credit_transactions
    ADD CONSTRAINT sms_credit_transactions_pkey PRIMARY KEY (id);
ALTER TABLE viber_country_rates
    ADD CONSTRAINT viber_country_rates_pkey PRIMARY KEY (country_code, category);
ALTER TABLE viber_credit_accounts
    ADD CONSTRAINT viber_credit_accounts_org_id_key UNIQUE (org_id);
ALTER TABLE viber_credit_accounts
    ADD CONSTRAINT viber_credit_accounts_pkey PRIMARY KEY (id);
ALTER TABLE viber_credit_transactions
    ADD CONSTRAINT viber_credit_transactions_pkey PRIMARY KEY (id);
ALTER TABLE wa_country_rates
    ADD CONSTRAINT wa_country_rates_pkey PRIMARY KEY (country_code, category);
ALTER TABLE wa_credit_accounts
    ADD CONSTRAINT wa_credit_accounts_org_id_key UNIQUE (org_id);
ALTER TABLE wa_credit_accounts
    ADD CONSTRAINT wa_credit_accounts_pkey PRIMARY KEY (id);
ALTER TABLE wa_credit_transactions
    ADD CONSTRAINT wa_credit_transactions_pkey PRIMARY KEY (id);
CREATE INDEX billing_transactions_org_idx ON billing_transactions USING btree (org_id, created_at DESC);
CREATE INDEX line_credit_txn_created_idx ON line_credit_transactions USING btree (created_at);
CREATE INDEX line_credit_txn_org_idx ON line_credit_transactions USING btree (org_id);
CREATE INDEX sms_credit_txn_created_idx ON sms_credit_transactions USING btree (created_at);
CREATE INDEX sms_credit_txn_org_idx ON sms_credit_transactions USING btree (org_id);
CREATE INDEX viber_credit_txn_created_idx ON viber_credit_transactions USING btree (created_at);
CREATE INDEX viber_credit_txn_org_idx ON viber_credit_transactions USING btree (org_id);
CREATE INDEX wa_credit_txn_created_idx ON wa_credit_transactions USING btree (created_at);
CREATE INDEX wa_credit_txn_org_idx ON wa_credit_transactions USING btree (org_id);
ALTER TABLE billing_transactions
    ADD CONSTRAINT billing_transactions_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE line_credit_accounts
    ADD CONSTRAINT line_credit_accounts_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE line_credit_transactions
    ADD CONSTRAINT line_credit_transactions_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE line_monthly_usage
    ADD CONSTRAINT line_monthly_usage_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE sms_credit_accounts
    ADD CONSTRAINT sms_credit_accounts_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE sms_credit_transactions
    ADD CONSTRAINT sms_credit_transactions_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE viber_credit_accounts
    ADD CONSTRAINT viber_credit_accounts_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE viber_credit_transactions
    ADD CONSTRAINT viber_credit_transactions_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE wa_credit_accounts
    ADD CONSTRAINT wa_credit_accounts_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
ALTER TABLE wa_credit_transactions
    ADD CONSTRAINT wa_credit_transactions_org_id_fkey FOREIGN KEY (org_id) REFERENCES orgs(id) ON DELETE CASCADE;
