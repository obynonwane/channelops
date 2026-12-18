-- UP
-- Row-level security that the database can enforce on its own (ADR 0025).
-- A request runs in a transaction that sets app.org_id (transaction-local) and switches to channelops_app,
-- a role that does not own the tables, so these policies apply to it. The privileged connection (table owner)
-- is exempt, which is what the worker, the admin routes, the public token routes and migrations use.

-- The owner connection must stay exempt from the policies below. Stop here if the account running this migration is
-- neither the owner of the tables nor allowed to bypass row-level security: it would lose access to them.
DO $$
DECLARE owner_name text;
BEGIN
  SELECT tableowner INTO owner_name FROM pg_tables WHERE schemaname = 'public' AND tablename = 'orgs';
  IF NOT (pg_has_role(current_user, owner_name, 'USAGE')
          OR (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user)) THEN
    RAISE EXCEPTION 'This account (%) neither owns the tables nor bypasses row-level security; the new policies would lock it out.', current_user;
  END IF;
END $$;

-- The policies from 0041 also allow a row when is_admin_bypass() is true, and a session running as channelops_app
-- could set that. Staff and token routes use the owner connection instead, so the bypass is switched off.
CREATE OR REPLACE FUNCTION is_admin_bypass() RETURNS BOOLEAN AS $$
  SELECT false;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Tables with an org_id column that 0041 did not cover (admin_* tables are staff-only and get no policy).
ALTER TABLE ack_escalation_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ack_escalation_configs_isolation ON ack_escalation_configs USING (org_id = current_org_id());
ALTER TABLE announcement_ack_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_ack_configs_isolation ON announcement_ack_configs USING (org_id = current_org_id());
ALTER TABLE billing_customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY billing_customers_isolation ON billing_customers USING (org_id = current_org_id());
ALTER TABLE billing_method_updates ENABLE ROW LEVEL SECURITY;
CREATE POLICY billing_method_updates_isolation ON billing_method_updates USING (org_id = current_org_id());
ALTER TABLE credit_holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_holds_isolation ON credit_holds USING (org_id = current_org_id());
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_ledger_isolation ON credit_ledger USING (org_id = current_org_id());
ALTER TABLE credit_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_requests_isolation ON credit_requests USING (org_id = current_org_id());
ALTER TABLE credit_wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_wallets_isolation ON credit_wallets USING (org_id = current_org_id());
ALTER TABLE dsar_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY dsar_requests_isolation ON dsar_requests USING (org_id = current_org_id());
ALTER TABLE endpoint_monitor_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_rules_isolation ON endpoint_monitor_rules USING (org_id = current_org_id());
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoices_isolation ON invoices USING (org_id = current_org_id());
ALTER TABLE legal_holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY legal_holds_isolation ON legal_holds USING (org_id = current_org_id());
ALTER TABLE managed_bot_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY managed_bot_requests_isolation ON managed_bot_requests USING (org_id = current_org_id());
ALTER TABLE message_archive ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_archive_isolation ON message_archive USING (org_id = current_org_id());
ALTER TABLE org_credit_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_credit_overrides_isolation ON org_credit_overrides USING (org_id = current_org_id());
ALTER TABLE org_email_domains ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_email_domains_isolation ON org_email_domains USING (org_id = current_org_id());
ALTER TABLE org_labels ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_labels_isolation ON org_labels USING (org_id = current_org_id());
ALTER TABLE outbound_webhook_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY outbound_webhook_deliveries_isolation ON outbound_webhook_deliveries USING (org_id = current_org_id());
ALTER TABLE pack_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY pack_purchases_isolation ON pack_purchases USING (org_id = current_org_id());
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY push_subscriptions_isolation ON push_subscriptions USING (org_id = current_org_id());
ALTER TABLE scheduled_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY scheduled_reports_isolation ON scheduled_reports USING (org_id = current_org_id());
ALTER TABLE seat_removals ENABLE ROW LEVEL SECURITY;
CREATE POLICY seat_removals_isolation ON seat_removals USING (org_id = current_org_id());
ALTER TABLE sla_breaches ENABLE ROW LEVEL SECURITY;
CREATE POLICY sla_breaches_isolation ON sla_breaches USING (org_id = current_org_id());
ALTER TABLE sla_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY sla_configs_isolation ON sla_configs USING (org_id = current_org_id());
ALTER TABLE sms_numbers ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_numbers_isolation ON sms_numbers USING (org_id = current_org_id());
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_isolation ON subscriptions USING (org_id = current_org_id());

-- Child tables with no org_id: a row belongs to the organisation of its parent.
ALTER TABLE ack_escalation_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY ack_escalation_contacts_isolation ON ack_escalation_contacts USING (config_id IN (SELECT id FROM ack_escalation_configs WHERE org_id = current_org_id()));
ALTER TABLE ack_escalation_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY ack_escalation_events_isolation ON ack_escalation_events USING (config_id IN (SELECT id FROM ack_escalation_configs WHERE org_id = current_org_id()));
ALTER TABLE endpoint_monitor_partner_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_partner_mappings_isolation ON endpoint_monitor_partner_mappings USING (monitor_id IN (SELECT id FROM endpoint_monitors WHERE org_id = current_org_id()));
ALTER TABLE endpoint_monitor_rule_conditions ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_rule_conditions_isolation ON endpoint_monitor_rule_conditions USING (rule_id IN (SELECT id FROM endpoint_monitor_rules WHERE org_id = current_org_id()));
ALTER TABLE endpoint_monitor_rule_destinations ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_rule_destinations_isolation ON endpoint_monitor_rule_destinations USING (rule_id IN (SELECT id FROM endpoint_monitor_rules WHERE org_id = current_org_id()));
ALTER TABLE endpoint_monitor_rule_partner_cooldowns ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_rule_partner_cooldowns_isolation ON endpoint_monitor_rule_partner_cooldowns USING (rule_id IN (SELECT id FROM endpoint_monitor_rules WHERE org_id = current_org_id()));
ALTER TABLE legal_hold_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY legal_hold_items_isolation ON legal_hold_items USING (hold_id IN (SELECT id FROM legal_holds WHERE org_id = current_org_id()));
ALTER TABLE partner_channel_pauses ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_channel_pauses_isolation ON partner_channel_pauses USING (partner_id IN (SELECT id FROM partners WHERE org_id = current_org_id()));
ALTER TABLE partner_segment_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_segment_members_isolation ON partner_segment_members USING (partner_id IN (SELECT id FROM partners WHERE org_id = current_org_id()));

-- The role a request drops to. NOLOGIN: nobody connects as it, a connection SETs ROLE to it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    CREATE ROLE channelops_app NOLOGIN NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT channelops_app TO %I', current_user);
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not created or granted: this account may not create roles. Create it as the database owner (deploy/REFERENCE.md).';
END $$;

-- Deny by default: the role gets only tables that have a policy, plus read access to a short list of reference tables.
-- No default privileges: a table added later has no access for the role until a migration grants it and adds its policy.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    GRANT USAGE ON SCHEMA public TO channelops_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO channelops_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO channelops_app;
    FOR t IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
               AND c.relrowsecurity AND c.relname NOT LIKE 'admin\_%' LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO channelops_app', t);
    END LOOP;
    GRANT SELECT ON blog_posts, credit_packs, credit_rates, credit_types, feature_flags, system_settings TO channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app was not granted access to the tables: run the grants as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
-- Restores 0041's bypass function and removes the policies and role added here.
CREATE OR REPLACE FUNCTION is_admin_bypass() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.admin_bypass', true) = 'true';
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

DROP POLICY IF EXISTS ack_escalation_configs_isolation ON ack_escalation_configs;
ALTER TABLE ack_escalation_configs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_ack_configs_isolation ON announcement_ack_configs;
ALTER TABLE announcement_ack_configs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_customers_isolation ON billing_customers;
ALTER TABLE billing_customers DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_method_updates_isolation ON billing_method_updates;
ALTER TABLE billing_method_updates DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS credit_holds_isolation ON credit_holds;
ALTER TABLE credit_holds DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS credit_ledger_isolation ON credit_ledger;
ALTER TABLE credit_ledger DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS credit_requests_isolation ON credit_requests;
ALTER TABLE credit_requests DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS credit_wallets_isolation ON credit_wallets;
ALTER TABLE credit_wallets DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dsar_requests_isolation ON dsar_requests;
ALTER TABLE dsar_requests DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_rules_isolation ON endpoint_monitor_rules;
ALTER TABLE endpoint_monitor_rules DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invoices_isolation ON invoices;
ALTER TABLE invoices DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS legal_holds_isolation ON legal_holds;
ALTER TABLE legal_holds DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS managed_bot_requests_isolation ON managed_bot_requests;
ALTER TABLE managed_bot_requests DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS message_archive_isolation ON message_archive;
ALTER TABLE message_archive DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_credit_overrides_isolation ON org_credit_overrides;
ALTER TABLE org_credit_overrides DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_email_domains_isolation ON org_email_domains;
ALTER TABLE org_email_domains DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_labels_isolation ON org_labels;
ALTER TABLE org_labels DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outbound_webhook_deliveries_isolation ON outbound_webhook_deliveries;
ALTER TABLE outbound_webhook_deliveries DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pack_purchases_isolation ON pack_purchases;
ALTER TABLE pack_purchases DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_isolation ON push_subscriptions;
ALTER TABLE push_subscriptions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scheduled_reports_isolation ON scheduled_reports;
ALTER TABLE scheduled_reports DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS seat_removals_isolation ON seat_removals;
ALTER TABLE seat_removals DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sla_breaches_isolation ON sla_breaches;
ALTER TABLE sla_breaches DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sla_configs_isolation ON sla_configs;
ALTER TABLE sla_configs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sms_numbers_isolation ON sms_numbers;
ALTER TABLE sms_numbers DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
ALTER TABLE subscriptions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ack_escalation_contacts_isolation ON ack_escalation_contacts;
ALTER TABLE ack_escalation_contacts DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ack_escalation_events_isolation ON ack_escalation_events;
ALTER TABLE ack_escalation_events DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_partner_mappings_isolation ON endpoint_monitor_partner_mappings;
ALTER TABLE endpoint_monitor_partner_mappings DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_rule_conditions_isolation ON endpoint_monitor_rule_conditions;
ALTER TABLE endpoint_monitor_rule_conditions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_rule_destinations_isolation ON endpoint_monitor_rule_destinations;
ALTER TABLE endpoint_monitor_rule_destinations DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_rule_partner_cooldowns_isolation ON endpoint_monitor_rule_partner_cooldowns;
ALTER TABLE endpoint_monitor_rule_partner_cooldowns DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS legal_hold_items_isolation ON legal_hold_items;
ALTER TABLE legal_hold_items DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_channel_pauses_isolation ON partner_channel_pauses;
ALTER TABLE partner_channel_pauses DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_segment_members_isolation ON partner_segment_members;
ALTER TABLE partner_segment_members DISABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM channelops_app;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM channelops_app;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM channelops_app;
    REVOKE USAGE ON SCHEMA public FROM channelops_app;
    REVOKE channelops_app FROM current_user;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'channelops_app keeps its grants: this account may not revoke them.';
END $$;

-- A role belongs to the whole database cluster, so it cannot be dropped while it still has grants in another database.
-- That is a separate step so that failing here does not undo the revokes above.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channelops_app') THEN
    DROP ROLE channelops_app;
  END IF;
EXCEPTION WHEN insufficient_privilege OR dependent_objects_still_exist THEN
  RAISE NOTICE 'channelops_app was left in place.';
END $$;
