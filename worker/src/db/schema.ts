import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  date,
  numeric,
  jsonb,
  integer,
  index,
  unique,
  uniqueIndex,
  primaryKey,
  customType,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// PostgreSQL INET type (Drizzle doesn't expose this natively yet)
const inet = customType<{ data: string }>({
  dataType() {
    return 'inet';
  },
});

// ─── ORGANISATIONS ──────────────────────────────────────────────────────────

/** Where each `{{field}}` in an announcement gets its value. */
export type MergeFieldSources = Record<
  string,
  { source: 'receiver_field' | 'receiver_name' | 'message_value' | 'as_written'; value?: string | undefined }
>;

export const orgs = pgTable('orgs', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  plan: text('plan').notNull().default('trial'),
  displayName: text('display_name'),
  logoUrl: text('logo_url'),
  emailFromName: text('email_from_name'),
  emailPausedAt: timestamp('email_paused_at', { withTimezone: true }),
  emailPausedReason: text('email_paused_reason'),
  emailDomain: text('email_domain'),
  emailDomainVerified: boolean('email_domain_verified').notNull().default(false),
  customDomain: text('custom_domain'),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  emergencyStopActive: boolean('emergency_stop_active').notNull().default(false),
  freqWarnWeekly: integer('freq_warn_weekly').default(5),
  freqBlockWeekly: integer('freq_block_weekly'),
  subscriptionRenewsAt: timestamp('subscription_renews_at', { withTimezone: true }),
  paymentFailureCount: integer('payment_failure_count').notNull().default(0),
  readOnlyAt: timestamp('read_only_at', { withTimezone: true }),
  firstMonthDigestSentAt: timestamp('first_month_digest_sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orgEmailDomains = pgTable(
  'org_email_domains',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id').notNull(),
    domain: text('domain').notNull(),
    resendDomainId: text('resend_domain_id'),
    provider: text('provider').notNull().default('resend'),
    providerDomainId: text('provider_domain_id'),
    receivingStatus: text('receiving_status').notNull().default('off'),
    replySubdomain: text('reply_subdomain'),
    status: text('status').notNull().default('pending'),
    fromName: text('from_name').notNull().default(''),
    fromAddress: text('from_address').notNull().default(''),
    dnsRecords: jsonb('dns_records'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('org_email_domains_org_domain_uniq_w').on(t.orgId, t.domain),
    index('org_email_domains_org_idx_w').on(t.orgId, t.createdAt),
  ],
);

// ─── USERS ──────────────────────────────────────────────────────────────────
// NOTE: the one_owner_per_org EXCLUDE constraint is enforced at the DB level
// (migration 0001) using btree_gist — not representable in Drizzle schema.

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id),
  orgRole: text('org_role'), // 'org_owner' | 'org_admin' | null
  mfaSecret: text('mfa_secret'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  ssoProvider: text('sso_provider'),
  ssoSubject: text('sso_subject'),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  approvalUnavailableUntil: timestamp('approval_unavailable_until', { withTimezone: true }),
  approvalBackupUserId: uuid('approval_backup_user_id'),
});

// ─── SPACES ──────────────────────────────────────────────────────────────────

export const spaces = pgTable(
  'spaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('active'), // 'active' | 'archived'
    approvalMode: boolean('approval_mode').notNull().default(false),
    approvalQuorum: integer('approval_quorum').notNull().default(1),
    approvalDesignated: uuid('approval_designated'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    emailDomainId: uuid('email_domain_id'),
    emailFromAddress: text('email_from_address').notNull().default(''),
    emailFromName: text('email_from_name').notNull().default(''),
  },
  (t) => [unique().on(t.orgId, t.name)],
);

export const spaceMembers = pgTable(
  'space_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: text('role').notNull(), // 'space_admin' | 'space_operator' | 'space_drafter' | 'space_viewer'
    addedBy: uuid('added_by')
      .notNull()
      .references(() => users.id),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.spaceId, t.userId)],
);

// ─── PLATFORM CONNECTIONS ───────────────────────────────────────────────────

export const platformConnections = pgTable('platform_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id),
  platform: text('platform').notNull(),
  // 'slack' | 'teams' | 'telegram' | 'whatsapp' | 'discord' | 'email' | 'sms' |
  // 'line' | 'viber' | 'google_chat' | 'mattermost' | 'rocketchat'
  name: text('name').notNull(),
  status: text('status').notNull().default('active'),
  // 'active' | 'pending' | 'pending_meta' | 'pending_10dlc' | 'disconnected'
  meta: jsonb('meta'),
  // slack: {team_id, team_name, bot_user_id}
  // telegram: {bot_id, bot_username, webhook_url}
  // discord: {guild_id, guild_name, bot_user_id}
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Credentials (tokens, API keys) stored in secrets manager, NOT here.
});

// ─── PARTNERS ───────────────────────────────────────────────────────────────

export const partners = pgTable('partners', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id),
  spaceId: uuid('space_id')
    .notNull()
    .references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  meta: jsonb('meta'), // {website, notes, crm_id}
  timezone: text('timezone'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  lastContactedAt: timestamp('last_contacted_at', { withTimezone: true }),
  engagementStatus: text('engagement_status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── CHANNELS ───────────────────────────────────────────────────────────────

export const channels = pgTable(
  'channels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    platformConnectionId: uuid('platform_connection_id')
      .notNull()
      .references(() => platformConnections.id),
    partnerId: uuid('partner_id').references(() => partners.id),
    platform: text('platform').notNull(),
    externalId: text('external_id').notNull(), // Slack channel ID, Telegram chat_id, etc.
    name: text('name').notNull(),
    env: text('env').notNull().default('live'), // 'live' | 'test'
    monitor: boolean('monitor').notNull().default(false),
    sendOnly: boolean('send_only').notNull().default(false),
    noiseThreshold: text('noise_threshold').notNull().default('balanced'),
    // 'strict' | 'balanced' | 'permissive'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    isShared: boolean('is_shared').notNull().default(false),
    kind: text('kind'), // Discord only: text, voice, announcement, stage, forum or media; null until the next sync
  },
  (t) => [unique().on(t.orgId, t.platform, t.externalId)],
);

export const channelHealth = pgTable('channel_health', {
  channelId: uuid('channel_id')
    .primaryKey()
    .references(() => channels.id),
  status: text('status').notNull().default('connected'),
  // 'connected' | 'disconnected' | 'pending'
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
  circuitOpen: boolean('circuit_open').notNull().default(false),
  circuitOpenAt: timestamp('circuit_open_at', { withTimezone: true }),
  circuitOpenReason: text('circuit_open_reason'),
  failureCount24h: integer('failure_count_24h').notNull().default(0),
});

export const channelSpaceAssignments = pgTable(
  'channel_space_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    isPrimary: boolean('is_primary').notNull().default(true),
    shareMode: text('share_mode'), // 'send_enabled' | 'view_only' (when isPrimary = false)
    assignedBy: uuid('assigned_by')
      .notNull()
      .references(() => users.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.channelId, t.spaceId)],
);

export const audiences = pgTable(
  'audiences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('audiences_space_name_idx').on(t.spaceId, sql`lower(${t.name})`),
    index('audiences_org_idx').on(t.orgId),
  ],
);

export const channelAudiences = pgTable(
  'channel_audiences',
  {
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    audienceId: uuid('audience_id')
      .notNull()
      .references(() => audiences.id),
  },
  (t) => [
    primaryKey({ columns: [t.channelId, t.audienceId] }),
    index('channel_audiences_audience_idx').on(t.audienceId),
  ],
);

// ─── INVITES ────────────────────────────────────────────────────────────────

export const orgInvites = pgTable('org_invites', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id),
  email: text('email').notNull(),
  orgRole: text('org_role'), // 'org_admin' | null
  invitedBy: uuid('invited_by')
    .notNull()
    .references(() => users.id),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orgInviteSpaces = pgTable(
  'org_invite_spaces',
  {
    inviteId: uuid('invite_id')
      .notNull()
      .references(() => orgInvites.id),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id),
    role: text('role').notNull(),
  },
  (t) => [primaryKey({ columns: [t.inviteId, t.spaceId] })],
);

// ─── ANNOUNCEMENTS ──────────────────────────────────────────────────────────

export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id),
    title: text('title').notNull(),
    source: text('source').notNull(), // operator-authored Markdown (source of truth)
    status: text('status').notNull().default('draft'),
    // 'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'
    sendAt: timestamp('send_at', { withTimezone: true }), // null = send immediately on approval
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'set null' }),
    trackLinks: boolean('track_links').notNull().default(false),
    localTimeSend: boolean('local_time_send').notNull().default(false),
    templateId: uuid('template_id'),
    emailSubject: text('email_subject'),
    mergeFields: jsonb('merge_fields').$type<MergeFieldSources>().notNull().default({}),
    emailDomainId: uuid('email_domain_id'),
    urgent: boolean('urgent').notNull().default(false),
    escalationTimeoutHours: integer('escalation_timeout_hours'),
    escalationAction: text('escalation_action').default('expire'),
    requestAck: boolean('request_ack').notNull().default(false),
    ackDeadlineAt: timestamp('ack_deadline_at', { withTimezone: true }),
    maxAckFollowUps: integer('max_ack_follow_ups').notNull().default(3),
    attachmentUrls: jsonb('attachment_urls').$type<string[]>().notNull().default([]),
    attachments: jsonb('attachments')
      .$type<
        Array<{
          url: string;
          name: string;
          mimeType: string;
          size: number;
          kind: 'image' | 'video' | 'audio' | 'voice' | 'document';
        }>
      >()
      .notNull()
      .default([]),
    viaConnections: jsonb('via_connections').$type<Record<string, string>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('announcements_org_idx').on(t.orgId, t.createdAt),
    index('announcements_space_idx').on(t.spaceId, t.createdAt),
  ],
);

// One row per platform per announcement — rendered once, fanned out to all channels
export const variants = pgTable(
  'variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    payload: jsonb('payload').notNull(), // {title, text} or platform-specific structure
    waCategory: text('wa_category'),
    viberCategory: text('viber_category'),
  },
  (t) => [unique().on(t.announcementId, t.platform)],
);

// One row per channel per announcement — per-channel send outcome
export const deliveryLog = pgTable(
  'delivery_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id),
    status: text('status').notNull().default('pending'),
    // 'pending' | 'sent' | 'failed' | 'skipped' | 'held' (a scheduled send waiting for credits) | 'waiting' (WhatsApp notice sent, the full text waits for a reply)
    sentAt: timestamp('sent_at', { withTimezone: true }),
    error: text('error'),
    messageId: text('message_id'), // platform message ID (for threading, ack tracking)
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    messageIds: text('message_ids').array(), // every message of a split send, in order; the first is messageId
    attemptCount: integer('attempt_count').notNull().default(0),
  },
  (t) => [
    unique().on(t.announcementId, t.channelId),
    index('delivery_log_announcement_idx').on(t.announcementId),
    index('delivery_log_channel_idx').on(t.channelId),
  ],
);

// ─── BLOCK LIST ─────────────────────────────────────────────────────────────

export const blockList = pgTable(
  'block_list',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    identifier: text('identifier').notNull(), // email, phone, Telegram @username, etc.
    platform: text('platform'), // null = block on all platforms
    reason: text('reason'), // 'unsubscribe' | 'bounce' | 'manual' | 'stop'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.identifier, t.platform)],
);

// ─── ORG LABELS ─────────────────────────────────────────────────────────────

export const orgLabels = pgTable(
  'org_labels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    name: text('name').notNull(),
    color: text('color'),
  },
  (t) => [unique().on(t.orgId, t.name)],
);

// ─── AUDIT LOG ──────────────────────────────────────────────────────────────

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    spaceId: uuid('space_id').references(() => spaces.id), // null for org-level actions
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    action: text('action').notNull(), // 'announcement.sent' | 'member.invited' | etc.
    targetType: text('target_type'), // 'announcement' | 'member' | 'space' | 'channel' | etc.
    targetId: text('target_id'),
    metadata: jsonb('metadata'),
    ipAddress: inet('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_log_org_idx').on(t.orgId, t.createdAt),
    index('audit_log_space_idx').on(t.spaceId, t.createdAt),
    index('audit_log_actor_idx').on(t.actorId, t.createdAt),
  ],
);

// ─── REMINDERS ───────────────────────────────────────────────────────────────

export const reminderConfigs = pgTable(
  'reminder_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id),
    title: text('title').notNull(),
    message: text('message').notNull(),
    env: text('env').notNull().default('live'),
    status: text('status').notNull().default('active'),
    intervalHours: integer('interval_hours').notNull().default(24),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    maxSends: integer('max_sends').notNull().default(10),
    timeZone: text('time_zone').notNull().default('UTC'),
    attachmentUrls: text('attachment_urls').array().notNull().default([]),
    viaConnections: jsonb('via_connections').$type<Record<string, string>>().notNull().default({}),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('reminder_configs_org_idx').on(t.orgId), index('reminder_configs_space_idx').on(t.spaceId)],
);

export const reminderTargets = pgTable(
  'reminder_targets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reminderId: uuid('reminder_id')
      .notNull()
      .references(() => reminderConfigs.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id),
    status: text('status').notNull().default('pending'),
    sendCount: integer('send_count').notNull().default(0),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.reminderId, t.channelId),
    index('reminder_targets_reminder_idx').on(t.reminderId),
    index('reminder_targets_status_idx').on(t.status),
  ],
);

// ─── MONITORING ─────────────────────────────────────────────────────────────

export const monitoredMessages = pgTable(
  'monitored_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    externalMsgId: text('external_msg_id'),
    senderId: text('sender_id'),
    senderName: text('sender_name'),
    body: text('body').notNull(),
    classification: text('classification'),
    confidence: integer('confidence'),
    status: text('status').notNull().default('pending'),
    priority: text('priority').notNull().default('normal'),
    assigneeId: uuid('assignee_id').references(() => users.id),
    reclassifiedBy: uuid('reclassified_by').references(() => users.id),
    reclassifiedAt: timestamp('reclassified_at', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('monitored_messages_org_idx').on(t.orgId, t.receivedAt),
    index('monitored_messages_channel_idx').on(t.channelId, t.receivedAt),
    index('monitored_messages_status_idx').on(t.orgId, t.status),
  ],
);

// ─── ENDPOINT HEALTH MONITORS ────────────────────────────────────────────────

export const endpointMonitors = pgTable('endpoint_monitors', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id')
    .notNull()
    .references(() => spaces.id, { onDelete: 'cascade' }),
  attentionNote: text('attention_note'),
  name: text('name').notNull(),
  url: text('url').notNull(),
  method: text('method').notNull().default('GET'),
  intervalSeconds: integer('interval_seconds').notNull().default(60),
  timeoutMs: integer('timeout_ms').notNull().default(5000),
  expectedStatus: integer('expected_status').notNull().default(200),
  headers: jsonb('headers'),
  body: text('body'),
  alertContacts: jsonb('alert_contacts'),
  alertOnRecovery: boolean('alert_on_recovery').notNull().default(true),
  failThreshold: integer('fail_threshold').notNull().default(2),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  paused: boolean('paused').notNull().default(false),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  lastStatus: text('last_status'),
  lastResponseMs: integer('last_response_ms'),
  currentIncidentStart: timestamp('current_incident_start', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  checkType: text('check_type').notNull().default('status_code'),
  checkBodyContains: text('check_body_contains'),
  checkJsonPath: text('check_json_path'),
  checkJsonOperator: text('check_json_operator').default('eq'),
  checkJsonValue: text('check_json_value'),
  checkResponseTimeMs: integer('check_response_time_ms'),
  authType: text('auth_type').notNull().default('none'),
  authHeaderName: text('auth_header_name'),
  authHeaderValue: text('auth_header_value'),
  authUsername: text('auth_username'),
  authPassword: text('auth_password'),
  authQueryParam: text('auth_query_param'),
  authQueryValue: text('auth_query_value'),
  alertChannelIds: jsonb('alert_channel_ids'),
  partnerId: uuid('partner_id'),
  alertCooldownMinutes: integer('alert_cooldown_minutes').notNull().default(240),
});

export const endpointMonitorResults = pgTable(
  'endpoint_monitor_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    monitorId: uuid('monitor_id')
      .notNull()
      .references(() => endpointMonitors.id, { onDelete: 'cascade' }),
    statusCode: integer('status_code'),
    responseTimeMs: integer('response_time_ms'),
    isUp: boolean('is_up').notNull(),
    error: text('error'),
    resultType: text('result_type').notNull().default('check'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('emr_monitor_checked_idx').on(t.monitorId, t.checkedAt)],
);

export const endpointMonitorMaintenanceWindows = pgTable('endpoint_monitor_maintenance_windows', {
  id: uuid('id').primaryKey().defaultRandom(),
  monitorId: uuid('monitor_id')
    .notNull()
    .references(() => endpointMonitors.id, { onDelete: 'cascade' }),
  label: text('label'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── ENDPOINT MONITOR ROUTING RULES (§11.9) ──────────────────────────────────

export const endpointMonitorRules = pgTable(
  'endpoint_monitor_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    monitorId: uuid('monitor_id')
      .notNull()
      .references(() => endpointMonitors.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    stopOnMatch: boolean('stop_on_match').notNull().default(false),
    cooldownMinutes: integer('cooldown_minutes').notNull().default(60),
    lastFiredAt: timestamp('last_fired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('monitor_rules_monitor_idx').on(t.monitorId), index('monitor_rules_org_idx').on(t.orgId)],
);

export const endpointMonitorRuleConditions = pgTable(
  'endpoint_monitor_rule_conditions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => endpointMonitorRules.id, { onDelete: 'cascade' }),
    field: text('field').notNull(),
    operator: text('operator').notNull(),
    value: text('value').notNull(),
  },
  (t) => [index('monitor_rule_conditions_rule_idx').on(t.ruleId)],
);

export const endpointMonitorRuleDestinations = pgTable(
  'endpoint_monitor_rule_destinations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => endpointMonitorRules.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    config: jsonb('config').notNull().default({}),
  },
  (t) => [index('monitor_rule_destinations_rule_idx').on(t.ruleId)],
);

export const endpointMonitorRulePartnerCooldowns = pgTable(
  'endpoint_monitor_rule_partner_cooldowns',
  {
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => endpointMonitorRules.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    lastFiredAt: timestamp('last_fired_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.partnerId] })],
);

// ─── ACK ESCALATION (§19.9) ──────────────────────────────────────────────────

export const ackEscalationConfigs = pgTable(
  'ack_escalation_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    delayHours: integer('delay_hours').notNull().default(24),
    createTicket: boolean('create_ticket').notNull().default(false),
    ticketProvider: text('ticket_provider'),
    ticketProject: text('ticket_project'),
    emailSubject: text('email_subject'),
    emailBody: text('email_body'),
    firedAt: timestamp('fired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('ack_escl_ann_unique').on(t.announcementId),
    index('ack_escalation_configs_ann_idx').on(t.announcementId),
  ],
);

export const ackEscalationContacts = pgTable(
  'ack_escalation_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    configId: uuid('config_id')
      .notNull()
      .references(() => ackEscalationConfigs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ack_escalation_contacts_cfg_idx').on(t.configId)],
);

export const ackEscalationEvents = pgTable(
  'ack_escalation_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    configId: uuid('config_id')
      .notNull()
      .references(() => ackEscalationConfigs.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    channelLabel: text('channel_label'),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }).notNull().defaultNow(),
    ticketUrl: text('ticket_url'),
    emailSent: boolean('email_sent').notNull().default(false),
  },
  (t) => [
    index('ack_escalation_events_cfg_idx').on(t.configId),
    index('ack_escalation_events_partner_idx').on(t.partnerId),
  ],
);

// ─── APPROVAL VOTES ──────────────────────────────────────────────────────────

export const approvalVotes = pgTable(
  'approval_votes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    approverId: uuid('approver_id')
      .notNull()
      .references(() => users.id),
    vote: text('vote').notNull(), // 'approved' | 'rejected'
    note: text('note'),
    votedAt: timestamp('voted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.announcementId, t.approverId), index('approval_votes_ann_idx').on(t.announcementId)],
);

// ─── LINK CLICKS ─────────────────────────────────────────────────────────────

export const linkClicks = pgTable(
  'link_clicks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'set null' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    originalUrl: text('original_url').notNull(),
    shortCode: text('short_code').notNull().unique(),
    clickCount: integer('click_count').notNull().default(0),
    firstClickedAt: timestamp('first_clicked_at', { withTimezone: true }),
    lastClickedAt: timestamp('last_clicked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('link_clicks_ann_idx').on(t.announcementId)],
);

// ─── FREQUENCY LOG ───────────────────────────────────────────────────────────

export const frequencyLog = pgTable(
  'frequency_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id),
    announcementId: uuid('announcement_id').references(() => announcements.id),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('freq_log_partner_sent_idx').on(t.partnerId, t.sentAt)],
);

export const emailBounces = pgTable('email_bounces', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  bounceType: text('bounce_type').notNull(), // 'hard' | 'soft' | 'complaint'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const emailDailySends = pgTable(
  'email_daily_sends',
  {
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    domain: text('domain').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    sent: integer('sent').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.domain, t.day] })],
);

export const whatsappLinkedSessions = pgTable(
  'whatsapp_linked_sessions',
  {
    connectionId: uuid('connection_id')
      .primaryKey()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    credsEnc: text('creds_enc'),
    status: text('status').notNull().default('linking'),
    // 'linking' | 'active' | 'needs_relink' | 'logged_out' | 'paused'
    linkedNumber: text('linked_number'),
    proxyEnc: text('proxy_enc'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    linkedAt: timestamp('linked_at', { withTimezone: true }),
    warmupUntil: timestamp('warmup_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_linked_sessions_org_idx').on(t.orgId)],
);

export const whatsappLinkedKeys = pgTable(
  'whatsapp_linked_keys',
  {
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => whatsappLinkedSessions.connectionId, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    keyId: text('key_id').notNull(),
    valueEnc: text('value_enc').notNull(),
  },
  (t) => [primaryKey({ columns: [t.connectionId, t.type, t.keyId] })],
);

export const whatsappLinkedRiskAcceptances = pgTable(
  'whatsapp_linked_risk_acceptances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id').references(() => platformConnections.id, { onDelete: 'set null' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    noticeVersion: text('notice_version').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_linked_risk_acceptances_org_idx').on(t.orgId)],
);

export const whatsappLinkedTargets = pgTable(
  'whatsapp_linked_targets',
  {
    channelId: uuid('channel_id')
      .primaryKey()
      .references(() => channels.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    jid: text('jid').notNull(),
    kind: text('kind').notNull(),
    // 'group' | 'community_announcement' | 'newsletter'
    canPost: boolean('can_post').notNull().default(false),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('whatsapp_linked_targets_connection_idx').on(t.connectionId)],
);

export const emailDeliverabilityAlerts = pgTable(
  'email_deliverability_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    level: text('level').notNull(), // 'warn' | 'pause'
    kind: text('kind').notNull(), // 'bounce' | 'complaint'
    rate: numeric('rate').notNull(),
    sends: integer('sends').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('email_deliverability_alerts_open_idx')
      .on(t.orgId, t.kind, t.level)
      .where(sql`${t.resolvedAt} is null`),
  ],
);

// ─── WHATSAPP SESSIONS ───────────────────────────────────────────────────────

export const whatsappSessions = pgTable('whatsapp_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  channelId: uuid('channel_id')
    .notNull()
    .references(() => channels.id, { onDelete: 'cascade' })
    .unique(),
  sessionExpiresAt: timestamp('session_expires_at', { withTimezone: true }),
  fallbackTemplateId: text('fallback_template_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── ANNOUNCEMENT ACKNOWLEDGMENTS ───────────────────────────────────────────

export const announcementAcks = pgTable(
  'announcement_acks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id').references(() => partners.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    channelLabel: text('channel_label'),
    status: text('status').notNull().default('pending'),
    ackToken: text('ack_token').unique(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    extensionNote: text('extension_note'),
    nudgeCount: integer('nudge_count').notNull().default(0),
    creditShortNotifiedAt: timestamp('credit_short_notified_at', { withTimezone: true }),
    platform: text('platform'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.announcementId, t.partnerId),
    uniqueIndex('announcement_acks_channel_uniq')
      .on(t.announcementId, t.channelId)
      .where(sql`${t.partnerId} IS NULL`),
    index('ann_acks_ann_idx').on(t.announcementId),
    index('ann_acks_partner_idx').on(t.partnerId),
  ],
);

// ─── ANNOUNCEMENT CONFIRMATIONS (one row per person who pressed Confirm) ────

export const announcementConfirmations = pgTable(
  'announcement_confirmations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    ackId: uuid('ack_id')
      .notNull()
      .references(() => announcementAcks.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    discordUserId: text('discord_user_id').notNull(),
    displayName: text('display_name').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('announcement_confirmations_person_uniq').on(t.ackId, t.discordUserId),
    index('announcement_confirmations_ann_idx').on(t.announcementId),
  ],
);

// ─── RELATIONS ────────────────────────────────────────────────────────────────

export const spacesRelations = relations(spaces, ({ many }) => ({
  members: many(spaceMembers),
}));

export const spaceMembersRelations = relations(spaceMembers, ({ one }) => ({
  space: one(spaces, { fields: [spaceMembers.spaceId], references: [spaces.id] }),
  user: one(users, { fields: [spaceMembers.userId], references: [users.id] }),
}));

export const channelsRelations = relations(channels, ({ many }) => ({
  reminderTargets: many(reminderTargets),
}));

export const reminderConfigsRelations = relations(reminderConfigs, ({ many }) => ({
  targets: many(reminderTargets),
}));

export const reminderTargetsRelations = relations(reminderTargets, ({ one }) => ({
  reminder: one(reminderConfigs, { fields: [reminderTargets.reminderId], references: [reminderConfigs.id] }),
  channel: one(channels, { fields: [reminderTargets.channelId], references: [channels.id] }),
}));

// ─── CRM CONNECTIONS ─────────────────────────────────────────────────────────

export const crmConnections = pgTable(
  'crm_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // 'hubspot' | 'salesforce' | 'pipedrive' | 'attio'
    status: text('status').notNull().default('pending'), // 'pending' | 'connected' | 'error'
    meta: jsonb('meta'), // {access_token, refresh_token, portal_id, ...}
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.provider)],
);

// ─── SYSTEM SETTINGS ──────────────────────────────────────────────────────────

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  description: text('description').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── OUTBOUND WEBHOOKS ───────────────────────────────────────────────────────

export const outboundWebhooks = pgTable('outbound_webhooks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id')
    .notNull()
    .references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  url: text('url').notNull(),
  events: text('events').array().notNull().default([]),
  secret: text('secret').notNull(),
  lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const outboundWebhookDeliveries = pgTable(
  'outbound_webhook_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    webhookId: uuid('webhook_id')
      .notNull()
      .references(() => outboundWebhooks.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attemptCount: integer('attempt_count').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    responseStatus: integer('response_status'),
    responseMs: integer('response_ms'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  },
  (t) => [
    index('owdel_webhook_idx').on(t.webhookId),
    index('owdel_org_idx').on(t.orgId),
    index('owdel_created_idx').on(t.createdAt),
  ],
);

// ─── AGENT TRIGGER RULES ─────────────────────────────────────────────────────

export const agentTriggerRules = pgTable('agent_trigger_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id')
    .notNull()
    .references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  source: text('source').notNull(),
  autoApprove: boolean('auto_approve').notNull().default(false),
  webhookUrl: text('webhook_url').notNull(),
  webhookSecret: text('webhook_secret').notNull(),
  lastFiredAt: timestamp('last_fired_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── PARTNER FIELD DEFINITIONS ────────────────────────────────────────────────

export const partnerFieldDefinitions = pgTable(
  'partner_field_definitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    label: text('label').notNull(),
    fieldType: text('field_type').notNull().default('text'),
    required: boolean('required').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('partner_field_defs_space_idx').on(t.spaceId), unique().on(t.spaceId, t.slug)],
);

// ─── PARTNER CUSTOM FIELDS ────────────────────────────────────────────────────

export const partnerCustomFields = pgTable(
  'partner_custom_fields',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    fieldDefId: uuid('field_def_id')
      .notNull()
      .references(() => partnerFieldDefinitions.id, { onDelete: 'cascade' }),
    value: text('value'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('partner_custom_fields_partner_idx').on(t.partnerId), unique().on(t.partnerId, t.fieldDefId)],
);

// ─── WHATSAPP TEMPLATES ──────────────────────────────────────────────────────

export const whatsappTemplates = pgTable(
  'whatsapp_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    templateName: text('template_name').notNull(),
    templateId: text('template_id'),
    language: text('language').notNull().default('en_US'),
    category: text('category').notNull().default('MARKETING'),
    status: text('status').notNull().default('PENDING'),
    headerText: text('header_text'),
    bodyText: text('body_text').notNull(),
    footerText: text('footer_text'),
    rejectionReason: text('rejection_reason'),
    metaSyncedAt: timestamp('meta_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('wa_templates_org_idx').on(t.orgId, t.status), index('wa_templates_conn_idx').on(t.connectionId)],
);

// ─── DESIGNATED CONTACTS ──────────────────────────────────────────────────────

export const designatedContacts = pgTable(
  'designated_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    email: text('email'),
    phone: text('phone'),
    platform: text('platform'),
    platformId: text('platform_id'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('designated_contacts_partner_idx').on(t.partnerId)],
);

// ─── ANNOUNCEMENT LANGUAGE VARIANTS (Growth+) ────────────────────────────────

export const announcementLangVariants = pgTable(
  'announcement_lang_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    language: text('language').notNull(),
    source: text('source').notNull(),
    status: text('status').notNull().default('draft'),
    translatedBy: text('translated_by').notNull().default('manual'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('lang_variants_announcement_idx').on(t.announcementId), unique().on(t.announcementId, t.language)],
);

// ─── BYOK CREDENTIALS (Enterprise) ───────────────────────────────────────────

export const orgByokCredentials = pgTable(
  'org_byok_credentials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    encryptedKey: text('encrypted_key').notNull(),
    keyHint: text('key_hint').notNull(),
    verified: boolean('verified').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('byok_creds_org_idx').on(t.orgId), unique().on(t.orgId, t.provider)],
);

// ─── CORRECTION LOG (§8.9) ───────────────────────────────────────────────────

export const correctionLog = pgTable('correction_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  announcementId: uuid('announcement_id')
    .notNull()
    .references(() => announcements.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  correctedSource: text('corrected_source').notNull(),
  correctedTitle: text('corrected_title'),
  correctionType: text('correction_type').notNull().default('both'),
  correctedBy: uuid('corrected_by').notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── SCHEDULED REPORTS ───────────────────────────────────────────────────────

export const scheduledReports = pgTable(
  'scheduled_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    frequency: text('frequency').notNull(),
    format: text('format').notNull().default('csv'),
    recipientEmails: jsonb('recipient_emails').notNull().default([]),
    nextSendAt: timestamp('next_send_at', { withTimezone: true }).notNull(),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('scheduled_reports_org_idx').on(t.orgId), index('scheduled_reports_next_send_idx').on(t.nextSendAt)],
);

// ─── BRANDED REACH SUBSCRIPTIONS (Scale add-on) ───────────────────────────────

export const brandedReachSubscriptions = pgTable(
  'branded_reach_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' })
      .unique(),
    isActive: boolean('is_active').notNull().default(false),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    dedicatedWhatsappNumber: text('dedicated_whatsapp_number'),
    dedicatedSmsNumber: text('dedicated_sms_number'),
    alphaSenderId: text('alpha_sender_id'),
    alphaSenderApproved: boolean('alpha_sender_approved').notNull().default(false),
    telegramBotUsername: text('telegram_bot_username'),
    whatsappVerified: boolean('whatsapp_verified').notNull().default(false),
    showBrandInEmail: boolean('show_brand_in_email').notNull().default(true),
    showLogoInEmail: boolean('show_logo_in_email').notNull().default(true),
    customEmailFooter: text('custom_email_footer'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('branded_reach_org_idx').on(t.orgId)],
);

export const partnerSegments = pgTable(
  'partner_segments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    rules: jsonb('rules').notNull().default([]),
    alertOnJoin: boolean('alert_on_join').notNull().default(false),
    alertDestination: jsonb('alert_destination'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('partner_segments_space_idx').on(t.spaceId)],
);

export const partnerSegmentMembers = pgTable(
  'partner_segment_members',
  {
    segmentId: uuid('segment_id')
      .notNull()
      .references(() => partnerSegments.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('psm_segment_idx').on(t.segmentId), index('psm_partner_idx').on(t.partnerId)],
);

// ─── RELATIONS FOR MONITOR ROUTING RULES ────────────────────────────────────

export const endpointMonitorRulesRelations = relations(endpointMonitorRules, ({ many }) => ({
  conditions: many(endpointMonitorRuleConditions),
  destinations: many(endpointMonitorRuleDestinations),
}));

export const endpointMonitorRuleConditionsRelations = relations(endpointMonitorRuleConditions, ({ one }) => ({
  rule: one(endpointMonitorRules, {
    fields: [endpointMonitorRuleConditions.ruleId],
    references: [endpointMonitorRules.id],
  }),
}));

export const endpointMonitorRuleDestinationsRelations = relations(endpointMonitorRuleDestinations, ({ one }) => ({
  rule: one(endpointMonitorRules, {
    fields: [endpointMonitorRuleDestinations.ruleId],
    references: [endpointMonitorRules.id],
  }),
}));

// ─── RELATIONS FOR ACK ESCALATION ───────────────────────────────────────────

export const ackEscalationConfigsRelations = relations(ackEscalationConfigs, ({ many }) => ({
  contacts: many(ackEscalationContacts),
  events: many(ackEscalationEvents),
}));

export const ackEscalationContactsRelations = relations(ackEscalationContacts, ({ one }) => ({
  config: one(ackEscalationConfigs, {
    fields: [ackEscalationContacts.configId],
    references: [ackEscalationConfigs.id],
  }),
}));

export const ackEscalationEventsRelations = relations(ackEscalationEvents, ({ one }) => ({
  config: one(ackEscalationConfigs, { fields: [ackEscalationEvents.configId], references: [ackEscalationConfigs.id] }),
  partner: one(partners, { fields: [ackEscalationEvents.partnerId], references: [partners.id] }),
}));

// ─── SMS NUMBERS ──────────────────────────────────────────────────────────────

export const smsNumbers = pgTable(
  'sms_numbers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id').notNull(),
    twilioNumberSid: text('twilio_number_sid').notNull(),
    phoneNumber: text('phone_number').notNull(),
    status: text('status').notNull().default('active'),
    provisionedAt: timestamp('provisioned_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sms_numbers_org_idx_w').on(t.orgId), index('sms_numbers_expires_idx_w').on(t.expiresAt)],
);

export const notificationPreferences = pgTable('notification_preferences', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  emailOn: jsonb('email_on').$type<string[]>().notNull().default(['send_failed', 'channel_disconnected']),
  slackOn: jsonb('slack_on').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── CREDIT WALLETS ──────────────────────────────────────────────────────────

export const creditWallets = pgTable(
  'credit_wallets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    creditType: text('credit_type').notNull(),
    allowanceBalance: integer('allowance_balance').notNull().default(0),
    topupBalance: integer('topup_balance').notNull().default(0),
    allowancePeriodStart: timestamp('allowance_period_start', { withTimezone: true }),
    allowancePeriodEnd: timestamp('allowance_period_end', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('credit_wallets_person_uq')
      .on(t.orgId, t.userId, t.creditType)
      .where(sql`${t.userId} IS NOT NULL`),
    uniqueIndex('credit_wallets_reserve_uq')
      .on(t.orgId, t.creditType)
      .where(sql`${t.userId} IS NULL`),
  ],
);

export const creditHolds = pgTable('credit_holds', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  announcementId: uuid('announcement_id').notNull(),
  userId: uuid('user_id').notNull(),
  creditType: text('credit_type').notNull(),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('held'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
});

export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    walletId: uuid('wallet_id')
      .notNull()
      .references(() => creditWallets.id, { onDelete: 'cascade' }),
    creditType: text('credit_type').notNull(),
    bucket: text('bucket').notNull(),
    amount: integer('amount').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    reason: text('reason').notNull(),
    reference: text('reference'),
    actorUserId: uuid('actor_user_id'),
    allowancePeriodEnd: timestamp('allowance_period_end', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('credit_ledger_reference_idx').on(t.orgId, t.creditType, t.reference)],
);

export const creditRates = pgTable(
  'credit_rates',
  {
    creditType: text('credit_type').notNull(),
    country: text('country').notNull(),
    category: text('category').notNull(),
    creditsPerSend: integer('credits_per_send').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.creditType, t.country, t.category] })],
);

export const connectionBrandings = pgTable('connection_brandings', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  connectionId: uuid('connection_id').notNull(),
  spaceId: uuid('space_id'),
  displayName: text('display_name'),
  description: text('description'),
  logoUrl: text('logo_url'),
});

export const channelConnections = pgTable(
  'channel_connections',
  {
    channelId: uuid('channel_id').notNull(),
    connectionId: uuid('connection_id').notNull(),
    orgId: uuid('org_id').notNull(),
    presence: text('presence').notNull().default('unknown'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.connectionId] })],
);

export const emailThreads = pgTable(
  'email_threads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }),
    token: text('token').notNull().unique(),
    recipientAddress: text('recipient_address').notNull(),
    replyDomain: text('reply_domain').notNull(),
    announcementId: uuid('announcement_id').references(() => announcements.id, { onDelete: 'set null' }),
    reminderId: uuid('reminder_id').references(() => reminderConfigs.id, { onDelete: 'set null' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('email_threads_org_recipient_idx').on(t.orgId, t.recipientAddress),
    uniqueIndex('email_threads_send_uniq')
      .on(t.orgId, t.announcementId, t.channelId, t.recipientAddress)
      .where(sql`${t.announcementId} is not null and ${t.channelId} is not null`),
  ],
);
