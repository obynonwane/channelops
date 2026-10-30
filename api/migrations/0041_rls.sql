-- UP
-- Postgres Row-Level Security for all org-scoped tables.
-- Every query must set: SELECT set_config('app.org_id', '<uuid>', false)
-- Admin bypass: SELECT set_config('app.admin_bypass', 'true', false)
-- NOTE: For full enforcement, run PgBouncer in session mode (not transaction mode)
-- so connection-level settings persist across queries in the same request.

-- Helper functions ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION current_org_id() RETURNS UUID AS $$
  SELECT nullif(current_setting('app.org_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION is_admin_bypass() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.admin_bypass', true) = 'true';
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Shorthand USING expression used in every policy:
-- org_id = current_org_id() OR is_admin_bypass()
-- Tables without direct org_id use a subquery for the first condition.

-- ── Direct org_id tables ──────────────────────────────────────────────────────

ALTER TABLE orgs ENABLE ROW LEVEL SECURITY;
CREATE POLICY orgs_isolation ON orgs
  USING (id = current_org_id() OR is_admin_bypass());

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_isolation ON users
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE spaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY spaces_isolation ON spaces
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE platform_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_connections_isolation ON platform_connections
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY partners_isolation ON partners
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
CREATE POLICY channels_isolation ON channels
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE org_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_invites_isolation ON org_invites
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcements_isolation ON announcements
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE block_list ENABLE ROW LEVEL SECURITY;
CREATE POLICY block_list_isolation ON block_list
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_isolation ON audit_log
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE reminder_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY reminder_configs_isolation ON reminder_configs
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE monitored_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY monitored_messages_isolation ON monitored_messages
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE outbound_webhooks ENABLE ROW LEVEL SECURITY;
CREATE POLICY outbound_webhooks_isolation ON outbound_webhooks
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE agent_trigger_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY agent_trigger_rules_isolation ON agent_trigger_rules
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE routing_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY routing_rules_isolation ON routing_rules
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_preferences_isolation ON notification_preferences
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE labels ENABLE ROW LEVEL SECURITY;
CREATE POLICY labels_isolation ON labels
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE announcement_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_templates_isolation ON announcement_templates
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE frequency_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY frequency_log_isolation ON frequency_log
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE partner_portal_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_portal_tokens_isolation ON partner_portal_tokens
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE email_bounces ENABLE ROW LEVEL SECURITY;
CREATE POLICY email_bounces_isolation ON email_bounces
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE whatsapp_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_sessions_isolation ON whatsapp_sessions
  USING (
    channel_id IN (SELECT id FROM channels WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE correction_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY correction_log_isolation ON correction_log
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE crm_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY crm_connections_isolation ON crm_connections
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE announcement_acks ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_acks_isolation ON announcement_acks
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaigns_isolation ON campaigns
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE sso_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY sso_configs_isolation ON sso_configs
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_keys_isolation ON api_keys
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE scim_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY scim_tokens_isolation ON scim_tokens
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE endpoint_monitors ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitors_isolation ON endpoint_monitors
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE ask_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY ask_log_isolation ON ask_log
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE partner_field_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_field_definitions_isolation ON partner_field_definitions
  USING (
    space_id IN (SELECT id FROM spaces WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE partner_segments ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_segments_isolation ON partner_segments
  USING (
    space_id IN (SELECT id FROM spaces WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_templates_isolation ON whatsapp_templates
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE sms_registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_registrations_isolation ON sms_registrations
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE org_byok_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_byok_credentials_isolation ON org_byok_credentials
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE branded_reach_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY branded_reach_subscriptions_isolation ON branded_reach_subscriptions
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE org_override_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_override_history_isolation ON org_override_history
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE org_feature_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_feature_overrides_isolation ON org_feature_overrides
  USING (org_id = current_org_id() OR is_admin_bypass());

ALTER TABLE trial_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY trial_events_isolation ON trial_events
  USING (org_id = current_org_id() OR is_admin_bypass());

-- ── FK-only tables (no direct org_id — use subquery) ─────────────────────────

ALTER TABLE space_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY space_members_isolation ON space_members
  USING (
    space_id IN (SELECT id FROM spaces WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE channel_space_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY channel_space_assignments_isolation ON channel_space_assignments
  USING (
    space_id IN (SELECT id FROM spaces WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE org_invite_spaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_invite_spaces_isolation ON org_invite_spaces
  USING (
    invite_id IN (SELECT id FROM org_invites WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY variants_isolation ON variants
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE delivery_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_log_isolation ON delivery_log
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE reminder_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY reminder_targets_isolation ON reminder_targets
  USING (
    reminder_id IN (SELECT id FROM reminder_configs WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE approval_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY approval_votes_isolation ON approval_votes
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE campaign_announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaign_announcements_isolation ON campaign_announcements
  USING (
    campaign_id IN (SELECT id FROM campaigns WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE announcement_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_versions_isolation ON announcement_versions
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE link_clicks ENABLE ROW LEVEL SECURITY;
CREATE POLICY link_clicks_isolation ON link_clicks
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE announcement_lang_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_lang_variants_isolation ON announcement_lang_variants
  USING (
    announcement_id IN (SELECT id FROM announcements WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE endpoint_monitor_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_results_isolation ON endpoint_monitor_results
  USING (
    monitor_id IN (SELECT id FROM endpoint_monitors WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE endpoint_monitor_maintenance_windows ENABLE ROW LEVEL SECURITY;
CREATE POLICY endpoint_monitor_maintenance_windows_isolation ON endpoint_monitor_maintenance_windows
  USING (
    monitor_id IN (SELECT id FROM endpoint_monitors WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE partner_custom_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY partner_custom_fields_isolation ON partner_custom_fields
  USING (
    partner_id IN (SELECT id FROM partners WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE designated_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY designated_contacts_isolation ON designated_contacts
  USING (
    partner_id IN (SELECT id FROM partners WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

ALTER TABLE channel_health ENABLE ROW LEVEL SECURITY;
CREATE POLICY channel_health_isolation ON channel_health
  USING (
    channel_id IN (SELECT id FROM channels WHERE org_id = current_org_id())
    OR is_admin_bypass()
  );

-- ── System / auth tables — NO RLS (cross-org by design) ──────────────────────
-- plan_configs, feature_flags, system_settings: global config, no tenant isolation needed
-- admin_users, admin_audit_log, admin_approval_queue, admin_impersonation_sessions: admin app only
-- "user", session, account, verification, two_factor (Better Auth tables): auth system
-- schema_migrations: internal runner

-- DOWN
ALTER TABLE orgs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orgs_isolation ON orgs;

ALTER TABLE users DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_isolation ON users;

ALTER TABLE spaces DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS spaces_isolation ON spaces;

ALTER TABLE platform_connections DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_connections_isolation ON platform_connections;

ALTER TABLE partners DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partners_isolation ON partners;

ALTER TABLE channels DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channels_isolation ON channels;

ALTER TABLE org_invites DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_invites_isolation ON org_invites;

ALTER TABLE announcements DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcements_isolation ON announcements;

ALTER TABLE block_list DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS block_list_isolation ON block_list;

ALTER TABLE audit_log DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_log_isolation ON audit_log;

ALTER TABLE reminder_configs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reminder_configs_isolation ON reminder_configs;

ALTER TABLE monitored_messages DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS monitored_messages_isolation ON monitored_messages;

ALTER TABLE outbound_webhooks DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outbound_webhooks_isolation ON outbound_webhooks;

ALTER TABLE agent_trigger_rules DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS agent_trigger_rules_isolation ON agent_trigger_rules;

ALTER TABLE routing_rules DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS routing_rules_isolation ON routing_rules;

ALTER TABLE notification_preferences DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_preferences_isolation ON notification_preferences;

ALTER TABLE labels DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS labels_isolation ON labels;

ALTER TABLE announcement_templates DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_templates_isolation ON announcement_templates;

ALTER TABLE frequency_log DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS frequency_log_isolation ON frequency_log;

ALTER TABLE partner_portal_tokens DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_portal_tokens_isolation ON partner_portal_tokens;

ALTER TABLE email_bounces DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_bounces_isolation ON email_bounces;

ALTER TABLE whatsapp_sessions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_sessions_isolation ON whatsapp_sessions;

ALTER TABLE correction_log DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS correction_log_isolation ON correction_log;

ALTER TABLE crm_connections DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_connections_isolation ON crm_connections;

ALTER TABLE announcement_acks DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_acks_isolation ON announcement_acks;

ALTER TABLE campaigns DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS campaigns_isolation ON campaigns;

ALTER TABLE sso_configs DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sso_configs_isolation ON sso_configs;

ALTER TABLE api_keys DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS api_keys_isolation ON api_keys;

ALTER TABLE scim_tokens DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scim_tokens_isolation ON scim_tokens;

ALTER TABLE endpoint_monitors DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitors_isolation ON endpoint_monitors;

ALTER TABLE ask_log DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ask_log_isolation ON ask_log;

ALTER TABLE partner_field_definitions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_field_definitions_isolation ON partner_field_definitions;

ALTER TABLE partner_segments DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_segments_isolation ON partner_segments;

ALTER TABLE whatsapp_templates DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_templates_isolation ON whatsapp_templates;

ALTER TABLE sms_registrations DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sms_registrations_isolation ON sms_registrations;

ALTER TABLE org_byok_credentials DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_byok_credentials_isolation ON org_byok_credentials;

ALTER TABLE branded_reach_subscriptions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS branded_reach_subscriptions_isolation ON branded_reach_subscriptions;

ALTER TABLE org_override_history DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_override_history_isolation ON org_override_history;

ALTER TABLE org_feature_overrides DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_feature_overrides_isolation ON org_feature_overrides;

ALTER TABLE trial_events DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS trial_events_isolation ON trial_events;

ALTER TABLE space_members DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS space_members_isolation ON space_members;

ALTER TABLE channel_space_assignments DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_space_assignments_isolation ON channel_space_assignments;

ALTER TABLE org_invite_spaces DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_invite_spaces_isolation ON org_invite_spaces;

ALTER TABLE variants DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS variants_isolation ON variants;

ALTER TABLE delivery_log DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS delivery_log_isolation ON delivery_log;

ALTER TABLE reminder_targets DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reminder_targets_isolation ON reminder_targets;

ALTER TABLE approval_votes DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS approval_votes_isolation ON approval_votes;

ALTER TABLE campaign_announcements DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS campaign_announcements_isolation ON campaign_announcements;

ALTER TABLE announcement_versions DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_versions_isolation ON announcement_versions;

ALTER TABLE link_clicks DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS link_clicks_isolation ON link_clicks;

ALTER TABLE announcement_lang_variants DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_lang_variants_isolation ON announcement_lang_variants;

ALTER TABLE endpoint_monitor_results DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_results_isolation ON endpoint_monitor_results;

ALTER TABLE endpoint_monitor_maintenance_windows DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS endpoint_monitor_maintenance_windows_isolation ON endpoint_monitor_maintenance_windows;

ALTER TABLE partner_custom_fields DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS partner_custom_fields_isolation ON partner_custom_fields;

ALTER TABLE designated_contacts DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS designated_contacts_isolation ON designated_contacts;

ALTER TABLE channel_health DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_health_isolation ON channel_health;

DROP FUNCTION IF EXISTS current_org_id();
DROP FUNCTION IF EXISTS is_admin_bypass();
