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
  type AnyPgColumn,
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
  emailDomainResendId: text('email_domain_resend_id'),
  customDomain: text('custom_domain'),
  customDomainVerified: boolean('custom_domain_verified').notNull().default(false),
  customDomainVerifiedAt: timestamp('custom_domain_verified_at', { withTimezone: true }),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  mfaRequired: boolean('mfa_required').notNull().default(false),
  ssoOnly: boolean('sso_only').notNull().default(false),
  planOverrideChannels: integer('plan_override_channels'),
  planOverrideSeats: integer('plan_override_seats'),
  planOverrideSpaces: integer('plan_override_spaces'),
  emergencyStopActive: boolean('emergency_stop_active').notNull().default(false),
  emergencyStopAt: timestamp('emergency_stop_at', { withTimezone: true }),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedReason: text('suspended_reason'),
  deleting: boolean('deleting').notNull().default(false),
  deletingAt: timestamp('deleting_at', { withTimezone: true }),
  trialPausedAt: timestamp('trial_paused_at', { withTimezone: true }),
  trialPausedReason: text('trial_paused_reason'),
  trialDaysRemainingAtPause: integer('trial_days_remaining_at_pause'),
  planOverrideReason: text('plan_override_reason'),
  planOverrideExpiresAt: timestamp('plan_override_expires_at', { withTimezone: true }),
  freqWarnWeekly: integer('freq_warn_weekly').default(5),
  freqBlockWeekly: integer('freq_block_weekly'),
  paymentFailedAt: timestamp('payment_failed_at', { withTimezone: true }),
  paymentFailureCount: integer('payment_failure_count').notNull().default(0),
  readOnlyAt: timestamp('read_only_at', { withTimezone: true }),
  subscriptionRenewsAt: timestamp('subscription_renews_at', { withTimezone: true }),
  firstMonthDigestSentAt: timestamp('first_month_digest_sent_at', { withTimezone: true }),
  archiveEnabled: boolean('archive_enabled').notNull().default(false),
  archiveRetentionYears: integer('archive_retention_years').default(7),
  archiveS3Bucket: text('archive_s3_bucket'),
  archiveS3Prefix: text('archive_s3_prefix'),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── USERS ──────────────────────────────────────────────────────────────────
// NOTE: the one_owner_per_org EXCLUDE constraint is enforced at the DB level
// (migration 0001) using btree_gist — not representable in Drizzle schema.

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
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
  approvalUnavailableUntil: timestamp('approval_unavailable_until', { withTimezone: true }),
  approvalBackupUserId: uuid('approval_backup_user_id').references((): AnyPgColumn => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  tourSeenAt: timestamp('tour_seen_at', { withTimezone: true }),
  spaceChosenAt: timestamp('space_chosen_at', { withTimezone: true }),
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
    approvalDesignated: text('approval_designated'), // JSON array of user IDs; null = any admin
    approvalBackupApprover: uuid('approval_backup_approver').references(() => users.id),
    openToJoin: boolean('open_to_join').notNull().default(false), // members may join as viewers without an admin
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    archivedBy: uuid('archived_by').references(() => users.id),
    emailDomainId: uuid('email_domain_id').references(() => orgEmailDomains.id, { onDelete: 'set null' }),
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

export const spaceJoinRequests = pgTable(
  'space_join_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'declined' | 'withdrawn'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastNotifiedAt: timestamp('last_notified_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    grantedRole: text('granted_role'),
  },
  (t) => [
    uniqueIndex('space_join_requests_one_waiting_idx')
      .on(t.spaceId, t.userId)
      .where(sql`${t.status} = 'pending'`),
    index('space_join_requests_space_status_idx').on(t.spaceId, t.status),
    index('space_join_requests_org_status_idx').on(t.orgId, t.status),
  ],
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
  timezone: text('timezone'), // IANA timezone string e.g. 'Europe/London' — §8.10
  preferredLanguage: text('preferred_language').notNull().default('en'),
  preferredChannelId: uuid('preferred_channel_id'),
  contactVerifiedAt: timestamp('contact_verified_at', { withTimezone: true }),
  contactVerificationSentAt: timestamp('contact_verification_sent_at', { withTimezone: true }),
  meta: jsonb('meta'), // {website, notes, crm_id}
  lastContactedAt: timestamp('last_contacted_at', { withTimezone: true }),
  engagementStatus: text('engagement_status').notNull().default('active'), // 'active' | 'at_risk' | 'inactive'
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
    consentConfirmedBy: uuid('consent_confirmed_by').references(() => users.id, { onDelete: 'set null' }),
    consentConfirmedAt: timestamp('consent_confirmed_at', { withTimezone: true }),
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
  declinedAt: timestamp('declined_at', { withTimezone: true }),
  declineReason: text('decline_reason'),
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
    viaConnections: jsonb('via_connections').$type<Record<string, string>>().notNull().default({}),
    status: text('status').notNull().default('draft'),
    // 'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'
    sendAt: timestamp('send_at', { withTimezone: true }), // null = send immediately on approval
    trackLinks: boolean('track_links').notNull().default(false),
    localTimeSend: boolean('local_time_send').notNull().default(false),
    templateId: uuid('template_id'), // source template if created from one
    emailSubject: text('email_subject'),
    emailDesign: jsonb('email_design'),
    emailDesignId: uuid('email_design_id').references(() => emailDesigns.id, { onDelete: 'set null' }),
    mergeFields: jsonb('merge_fields').$type<MergeFieldSources>().notNull().default({}),
    emailDomainId: uuid('email_domain_id').references(() => orgEmailDomains.id, { onDelete: 'set null' }),
    urgent: boolean('urgent').notNull().default(false),
    escalationTimeoutHours: integer('escalation_timeout_hours'),
    escalationAction: text('escalation_action').default('expire'), // 'expire' | 'auto_approve' | 'escalate'
    audienceMode: text('audience_mode').notNull().default('all'),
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
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('announcements_org_idx').on(t.orgId, t.createdAt),
    index('announcements_space_idx').on(t.spaceId, t.createdAt),
  ],
);

export const announcementAudiences = pgTable(
  'announcement_audiences',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    audienceId: uuid('audience_id')
      .notNull()
      .references(() => audiences.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.announcementId, t.audienceId] }),
    index('announcement_audiences_audience_idx').on(t.audienceId),
  ],
);

export const announcementChannels = pgTable(
  'announcement_channels',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.announcementId, t.channelId] }),
    index('announcement_channels_channel_idx').on(t.channelId),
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
    waCategory: text('wa_category'), // 'marketing' | 'utility' | 'authentication' — set by AI classifier
    viberCategory: text('viber_category'), // 'promotional' | 'transactional' — set by AI classifier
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
    waCreditsCharged: integer('wa_credits_charged'), // credits deducted for this WA delivery
    viberCreditsCharged: integer('viber_credits_charged'), // credits deducted for this Viber delivery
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
    reason: text('reason'), // 'unsubscribe' | 'bounce' | 'complaint' | 'manual' | 'stop'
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
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }), // null for org-level actions
    actorId: uuid('actor_id').references(() => users.id), // null when the ChannelOps team acted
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
    viaConnections: jsonb('via_connections').$type<Record<string, string>>().notNull().default({}),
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
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'set null' }),
    announcementId: uuid('announcement_id').references(() => announcements.id, { onDelete: 'set null' }),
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

// ─── MONITORED MESSAGES ──────────────────────────────────────────────────────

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
    internalNotes: jsonb('internal_notes').$type<Array<{ userId: string; note: string; createdAt: string }>>(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('monitored_messages_org_idx').on(t.orgId, t.receivedAt),
    index('monitored_messages_channel_idx').on(t.channelId, t.receivedAt),
    index('monitored_messages_status_idx').on(t.orgId, t.status),
    uniqueIndex('monitored_messages_channel_msg_uniq')
      .on(t.channelId, t.externalMsgId)
      .where(sql`${t.externalMsgId} is not null`),
  ],
);

export const routingRules = pgTable('routing_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  conditions: jsonb('conditions')
    .$type<Array<{ field: string; operator: string; value: unknown }>>()
    .notNull()
    .default([]),
  destinations: jsonb('destinations').$type<Array<Record<string, unknown>>>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notificationPreferences = pgTable('notification_preferences', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  emailOn: jsonb('email_on')
    .$type<string[]>()
    .notNull()
    .default(['send_failed', 'channel_disconnected', 'credit_request']),
  slackOn: jsonb('slack_on').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const labels = pgTable('labels', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  color: text('color'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── ANNOUNCEMENT TEMPLATES (§6.4) ──────────────────────────────────────────

export const announcementTemplates = pgTable(
  'announcement_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    category: text('category'),
    description: text('description'),
    source: text('source').notNull(),
    visibility: text('visibility').notNull().default('org'), // 'personal' | 'org'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('announcement_templates_space_idx').on(t.spaceId)],
);

export const emailDesigns = pgTable(
  'email_designs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    content: jsonb('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('email_designs_space_name_idx').on(t.spaceId, sql`lower(${t.name})`)],
);

export const emailImages = pgTable(
  'email_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    url: text('url').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('email_images_space_idx').on(t.spaceId, t.createdAt.desc(), t.id)],
);

export const emailSignatures = pgTable(
  'email_signatures',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.orgId] })],
);

// ─── ANNOUNCEMENT VERSIONS (§8.11) ──────────────────────────────────────────

export const announcementVersions = pgTable(
  'announcement_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    source: text('source').notNull(),
    savedBy: uuid('saved_by')
      .notNull()
      .references(() => users.id),
    saveType: text('save_type').notNull().default('manual'), // 'manual' | 'auto' | 'ai' | 'submit'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.announcementId, t.version), index('ann_versions_ann_idx').on(t.announcementId)],
);

// ─── LINK CLICKS (§8.8) ─────────────────────────────────────────────────────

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

// ─── FREQUENCY LOG (§6.6) ───────────────────────────────────────────────────

export const frequencyLog = pgTable(
  'frequency_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id').references(() => announcements.id, { onDelete: 'set null' }),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('freq_log_partner_sent_idx').on(t.partnerId, t.sentAt)],
);

// ─── PARTNER PORTAL TOKENS (§5.16) ──────────────────────────────────────────

export const partnerPortalTokens = pgTable('partner_portal_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  partnerId: uuid('partner_id')
    .notNull()
    .references(() => partners.id, { onDelete: 'cascade' })
    .unique(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
});

// ─── EMAIL BOUNCES (§5.10.2) ─────────────────────────────────────────────────

export const emailBounces = pgTable(
  'email_bounces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    bounceType: text('bounce_type').notNull(), // 'hard' | 'soft' | 'complaint'
    bounceCode: text('bounce_code'),
    attemptCount: integer('attempt_count').notNull().default(1),
    eventId: text('event_id'),
    fromDomain: text('from_domain'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('email_bounces_org_idx').on(t.orgId, t.createdAt),
    uniqueIndex('email_bounces_event_idx')
      .on(t.orgId, t.eventId)
      .where(sql`${t.eventId} is not null`),
  ],
);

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

// ─── WHATSAPP SESSIONS (§5.5) ────────────────────────────────────────────────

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
  correctionType: text('correction_type').notNull().default('both'), // 'edit' | 'follow_up' | 'both'
  correctedBy: uuid('corrected_by')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('pending'), // 'pending' | 'sent' | 'failed'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── APPROVAL VOTES (§7.3) ───────────────────────────────────────────────────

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

// ─── CRM CONNECTIONS (§14.1) ─────────────────────────────────────────────────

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

// ─── ANNOUNCEMENT ACKS (§8.6, §19) ──────────────────────────────────────────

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
    status: text('status').notNull().default('pending'), // 'pending' | 'acknowledged' | 'extended'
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

// ─── ACK CONFIGS (§19.8) ─────────────────────────────────────────────────────

export const announcementAckConfigs = pgTable(
  'announcement_ack_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    intervalHours: integer('interval_hours').notNull().default(24),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
    maxReminders: integer('max_reminders').notNull().default(3),
    allowExtension: boolean('allow_extension').notNull().default(true),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('ack_cfg_ann_unique').on(t.announcementId), index('ack_configs_org_idx').on(t.orgId)],
);

// ─── CAMPAIGNS (§27) ─────────────────────────────────────────────────────────

export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('draft'), // draft | active | completed | archived
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('campaigns_space_idx').on(t.spaceId), index('campaigns_org_idx').on(t.orgId)],
);

export const campaignAnnouncements = pgTable(
  'campaign_announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    sendOrder: integer('send_order').notNull().default(0),
  },
  (t) => [
    unique().on(t.campaignId, t.announcementId),
    uniqueIndex('campaign_announcements_announcement_uniq').on(t.announcementId),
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

// ─── BETTER AUTH TABLES ───────────────────────────────────────────────────────
// These must match migration 0002_auth_tables.sql exactly.
// BA uses singular table names; our app tables use plural.

export const baUser = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  twoFactorEnabled: boolean('two_factor_enabled').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const baSession = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => baUser.id, { onDelete: 'cascade' }),
});

export const baAccount = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => baUser.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const baVerification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const baTwoFactor = pgTable('two_factor', {
  id: text('id').primaryKey(),
  secret: text('secret').notNull(),
  backupCodes: text('backup_codes').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => baUser.id, { onDelete: 'cascade' })
    .unique(),
  verified: boolean('verified').default(true),
  failedVerificationCount: integer('failed_verification_count').default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
});

export const deliveryLogRelations = relations(deliveryLog, ({ one }) => ({
  announcement: one(announcements, { fields: [deliveryLog.announcementId], references: [announcements.id] }),
  channel: one(channels, { fields: [deliveryLog.channelId], references: [channels.id] }),
}));

export const oauthStateUses = pgTable('oauth_state_uses', {
  stateHash: text('state_hash').primaryKey(),
  usedAt: timestamp('used_at', { withTimezone: true }).notNull().defaultNow(),
});

export const slackInstallLinks = pgTable(
  'slack_install_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    connectionId: uuid('connection_id').references(() => platformConnections.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('slack_install_links_org_created').on(t.orgId, t.createdAt.desc())],
);

export const connectionBrandings = pgTable(
  'connection_brandings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'cascade' }),
    displayName: text('display_name'),
    description: text('description'),
    logoUrl: text('logo_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('connection_brandings_default_idx')
      .on(t.connectionId)
      .where(sql`${t.spaceId} is null`),
    uniqueIndex('connection_brandings_space_idx')
      .on(t.connectionId, t.spaceId)
      .where(sql`${t.spaceId} is not null`),
  ],
);

export const channelConnections = pgTable(
  'channel_connections',
  {
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    presence: text('presence').notNull().default('unknown'), // 'present' | 'absent' | 'unknown'
    checkedAt: timestamp('checked_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.channelId, t.connectionId] }),
    index('channel_connections_connection_idx').on(t.connectionId),
  ],
);

export const connectionAudiences = pgTable(
  'connection_audiences',
  {
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => platformConnections.id, { onDelete: 'cascade' }),
    audienceId: uuid('audience_id')
      .notNull()
      .references(() => audiences.id, { onDelete: 'cascade' }),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.connectionId, t.audienceId] })],
);

// ─── SSO CONFIG (Growth+) ────────────────────────────────────────────────────

export const ssoConfigs = pgTable('sso_configs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' })
    .unique(),
  provider: text('provider').notNull().default('saml'),
  idpEntityId: text('idp_entity_id'),
  idpMetadataUrl: text('idp_metadata_url'),
  idpMetadataXml: text('idp_metadata_xml'),
  idpSsoUrl: text('idp_sso_url'),
  idpCertificate: text('idp_certificate'),
  emailDomain: text('email_domain').unique(),
  emailDomainVerified: boolean('email_domain_verified').notNull().default(false),
  spPrivateKey: text('sp_private_key'),
  ssoTestedAt: timestamp('sso_tested_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const samlCache = pgTable(
  'saml_cache',
  {
    key: text('key').primaryKey(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('saml_cache_expires_at_idx').on(t.expiresAt)],
);

// ─── API KEYS ────────────────────────────────────────────────────────────────

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull(),
  scopes: text('scopes').array().notNull().default([]),
  keyHash: text('key_hash').notNull().unique(),
  keyPreview: text('key_preview').notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── SCIM TOKENS (Scale+) ────────────────────────────────────────────────────

export const scimTokens = pgTable('scim_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull().default('Default'),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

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
  // Check condition fields (migration 0036)
  checkType: text('check_type').notNull().default('status_code'),
  checkBodyContains: text('check_body_contains'),
  checkJsonPath: text('check_json_path'),
  checkJsonOperator: text('check_json_operator').default('eq'),
  checkJsonValue: text('check_json_value'),
  checkResponseTimeMs: integer('check_response_time_ms'),
  // Auth fields
  authType: text('auth_type').notNull().default('none'),
  authHeaderName: text('auth_header_name'),
  authHeaderValue: text('auth_header_value'),
  authUsername: text('auth_username'),
  authPassword: text('auth_password'),
  authQueryParam: text('auth_query_param'),
  authQueryValue: text('auth_query_value'),
  // Alert routing to platform channels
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

// ─── ENDPOINT MONITOR PARTNER MAPPINGS (§11.9) ───────────────────────────────

export const endpointMonitorPartnerMappings = pgTable(
  'endpoint_monitor_partner_mappings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    monitorId: uuid('monitor_id')
      .notNull()
      .references(() => endpointMonitors.id, { onDelete: 'cascade' }),
    arrayPath: text('array_path').notNull(),
    idField: text('id_field').notNull(),
    fieldValue: text('field_value').notNull(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('emp_unique').on(t.monitorId, t.arrayPath, t.idField, t.fieldValue),
    index('emp_monitor_idx').on(t.monitorId),
    index('emp_partner_idx').on(t.partnerId),
  ],
);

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
    field: text('field').notNull(), // 'status_code' | 'response_time_ms' | 'body_contains' | 'consecutive_failures'
    operator: text('operator').notNull(), // 'eq' | 'neq' | 'gt' | 'lt' | 'contains' | 'not_contains'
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
    type: text('type').notNull(), // 'announce_partner' | 'announce_channel' | 'create_ticket' | 'email'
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
    ticketProvider: text('ticket_provider'), // 'linear' | 'jira'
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

// ─── ADMIN AUDIT LOG ─────────────────────────────────────────────────────────
// Internal audit log — separate from customer audit_log. Append-only.

export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorRole: text('actor_role').notNull(), // 'admin' | 'superadmin'
    action: text('action').notNull(), // 'org.plan_change' | 'org.suspend' | etc.
    targetType: text('target_type'), // 'org' | 'plan_config' | 'user'
    targetId: text('target_id'),
    targetName: text('target_name'),
    actorEmail: text('actor_email'),
    beforeState: jsonb('before_state'),
    afterState: jsonb('after_state'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_audit_log_created_idx').on(t.createdAt)],
);

// ─── TRIAL EVENTS ─────────────────────────────────────────────────────────────

export const trialEvents = pgTable(
  'trial_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    eventType: text('event_type').notNull(), // 'extended' | 'reset' | 'converted' | 'expired'
    daysAdded: integer('days_added'),
    actorRole: text('actor_role').notNull(), // 'system' | 'admin' | 'superadmin'
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trial_events_org_idx').on(t.orgId, t.createdAt)],
);

// ─── ADMIN USERS ──────────────────────────────────────────────────────────────
// Named admin panel accounts — separate from customer users.

export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'), // null until invite is accepted
  role: text('role').notNull().default('support'), // 'super_admin' | 'support' | 'growth'
  inviteToken: text('invite_token').unique(),
  inviteExpiresAt: timestamp('invite_expires_at', { withTimezone: true }),
  resetToken: text('reset_token').unique(),
  resetTokenExpiresAt: timestamp('reset_token_expires_at', { withTimezone: true }),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
});

// ─── PUSH SUBSCRIPTIONS ───────────────────────────────────────────────────────

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── ADMIN SESSIONS ───────────────────────────────────────────────────────────

export const adminSessions = pgTable('admin_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  jti: text('jti').unique().notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  role: text('role').notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  userAgent: text('user_agent'),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

// ─── ORG OVERRIDE HISTORY ─────────────────────────────────────────────────────

export const orgOverrideHistory = pgTable(
  'org_override_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    field: text('field').notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    reason: text('reason').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    actorEmail: text('actor_email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('org_override_history_org_idx').on(t.orgId, t.createdAt)],
);

// ─── FEATURE FLAGS ────────────────────────────────────────────────────────────

export const featureFlags = pgTable(
  'feature_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    flag: text('flag').notNull(),
    tier: text('tier').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    updatedBy: text('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.flag, t.tier)],
);

// ─── ORG FEATURE OVERRIDES ────────────────────────────────────────────────────

export const orgFeatureOverrides = pgTable(
  'org_feature_overrides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    flag: text('flag').notNull(),
    enabled: boolean('enabled').notNull(),
    reason: text('reason').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    actorEmail: text('actor_email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.flag)],
);

// ─── ADMIN APPROVAL QUEUE ─────────────────────────────────────────────────────

export const adminApprovalQueue = pgTable(
  'admin_approval_queue',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestedBy: text('requested_by').notNull(),
    actionType: text('action_type').notNull(),
    actionPayload: jsonb('action_payload').notNull(),
    reason: text('reason').notNull(),
    orgId: uuid('org_id').references(() => orgs.id, { onDelete: 'set null' }),
    orgName: text('org_name'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'expired'
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewReason: text('review_reason'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_approval_queue_status_idx').on(t.status, t.expiresAt)],
);

// ─── ADMIN IMPERSONATION SESSIONS ─────────────────────────────────────────────

export const adminImpersonationSessions = pgTable('admin_impersonation_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  token: text('token').notNull().unique(),
  adminEmail: text('admin_email').notNull(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  targetUserId: uuid('target_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

// ─── ASK LOG ─────────────────────────────────────────────────────────────────

export const askLog = pgTable(
  'ask_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id),
    spaceId: uuid('space_id').references(() => spaces.id),
    userId: uuid('user_id').references(() => users.id),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ask_log_org_idx').on(t.orgId, t.createdAt)],
);

// ─── SYSTEM SETTINGS ──────────────────────────────────────────────────────────

export { systemSettings } from './system-settings-table.js';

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

// ─── PARTNER SEGMENTS ─────────────────────────────────────────────────────────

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

// ─── SMS 10DLC REGISTRATION ───────────────────────────────────────────────────

export const smsRegistrations = pgTable(
  'sms_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id').references(() => platformConnections.id),
    brandSid: text('brand_sid'),
    brandStatus: text('brand_status').notNull().default('unregistered'),
    brandFailureReason: text('brand_failure_reason'),
    legalName: text('legal_name'),
    ein: text('ein'),
    brandType: text('brand_type').default('STANDARD'),
    vertical: text('vertical'),
    websiteUrl: text('website_url'),
    campaignSid: text('campaign_sid'),
    campaignStatus: text('campaign_status').notNull().default('unregistered'),
    campaignFailureReason: text('campaign_failure_reason'),
    useCase: text('use_case'),
    description: text('description'),
    sampleMessage1: text('sample_message_1'),
    sampleMessage2: text('sample_message_2'),
    brandSubmittedAt: timestamp('brand_submitted_at', { withTimezone: true }),
    campaignSubmittedAt: timestamp('campaign_submitted_at', { withTimezone: true }),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sms_registrations_org_idx').on(t.orgId), unique().on(t.orgId)],
);

// ─── SMS NUMBERS ─────────────────────────────────────────────────────────────

export const smsNumbers = pgTable(
  'sms_numbers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    twilioNumberSid: text('twilio_number_sid').notNull(),
    phoneNumber: text('phone_number').notNull(),
    status: text('status').notNull().default('active'),
    provisionedAt: timestamp('provisioned_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sms_numbers_org_idx').on(t.orgId)],
);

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
    index('credit_wallets_period_end_idx').on(t.allowancePeriodEnd),
  ],
);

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
  (t) => [
    index('credit_ledger_org_created_idx').on(t.orgId, t.createdAt),
    index('credit_ledger_wallet_created_idx').on(t.walletId, t.createdAt),
    index('credit_ledger_reference_idx').on(t.orgId, t.creditType, t.reference),
  ],
);

export const creditRequests = pgTable(
  'credit_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    requesterUserId: uuid('requester_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creditType: text('credit_type').notNull(),
    amount: integer('amount').notNull(),
    note: text('note'),
    status: text('status').notNull().default('pending'),
    approvedAmount: integer('approved_amount'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('credit_requests_org_status_idx').on(t.orgId, t.status, t.createdAt),
    index('credit_requests_requester_idx').on(t.requesterUserId),
  ],
);

export const seatRemovals = pgTable(
  'seat_removals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    takeEffectAt: timestamp('take_effect_at', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('seat_removals_one_pending_uq')
      .on(t.orgId, t.userId)
      .where(sql`${t.status} = 'pending'`),
    index('seat_removals_due_idx')
      .on(t.takeEffectAt)
      .where(sql`${t.status} = 'pending'`),
  ],
);

// ─── BILLING (ADR 0021) ──────────────────────────────────────────────────────

export const billingCustomers = pgTable(
  'billing_customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    customerRef: text('customer_ref').notNull(),
    methodRef: text('method_ref'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('billing_customers_org_provider_uq').on(t.orgId, t.provider)],
);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .unique()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  status: text('status').notNull().default('active'),
  interval: text('interval').notNull(),
  seats: integer('seats').notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  anchorDay: integer('anchor_day').notNull(),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(),
    reference: text('reference').notNull().unique(),
    kind: text('kind').notNull(),
    interval: text('interval').notNull(),
    seats: integer('seats').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    amountCents: integer('amount_cents').notNull(),
    status: text('status').notNull().default('open'),
    providerPaymentId: text('provider_payment_id'),
    failureReason: text('failure_reason'),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (t) => [index('invoices_org_created_idx').on(t.orgId, t.createdAt)],
);

export const packPurchases = pgTable('pack_purchases', {
  invoiceId: uuid('invoice_id')
    .primaryKey()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  packId: uuid('pack_id').references(() => creditPacks.id, { onDelete: 'set null' }),
  creditType: text('credit_type').notNull(),
  credits: integer('credits').notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  boughtBy: uuid('bought_by').references(() => users.id, { onDelete: 'set null' }),
  toReserve: boolean('to_reserve').notNull(),
});

export const creditHolds = pgTable(
  'credit_holds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creditType: text('credit_type').notNull(),
    amount: integer('amount').notNull(),
    status: text('status').notNull().default('held'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('credit_holds_one_held_uq')
      .on(t.announcementId, t.creditType)
      .where(sql`${t.status} = 'held'`),
    index('credit_holds_org_idx').on(t.orgId),
  ],
);

export const billingMethodUpdates = pgTable('billing_method_updates', {
  reference: text('reference').primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const billingEvents = pgTable(
  'billing_events',
  {
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.eventId] })],
);

// ─── CREDIT SETTINGS (staff-set) ─────────────────────────────────────────────

export const creditTypes = pgTable('credit_types', {
  creditType: text('credit_type').primaryKey(),
  allowancePerSeatMonthly: integer('allowance_per_seat_monthly').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const creditRates = pgTable(
  'credit_rates',
  {
    creditType: text('credit_type')
      .notNull()
      .references(() => creditTypes.creditType),
    country: text('country').notNull(),
    category: text('category').notNull(),
    creditsPerSend: integer('credits_per_send').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.creditType, t.country, t.category] })],
);

export const creditPacks = pgTable('credit_packs', {
  id: uuid('id').primaryKey().defaultRandom(),
  creditType: text('credit_type')
    .notNull()
    .references(() => creditTypes.creditType),
  name: text('name').notNull(),
  credits: integer('credits').notNull(),
  priceCents: integer('price_cents').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orgCreditOverrides = pgTable(
  'org_credit_overrides',
  {
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    creditType: text('credit_type')
      .notNull()
      .references(() => creditTypes.creditType),
    allowancePerSeat: integer('allowance_per_seat').notNull(),
    reason: text('reason').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    setBy: text('set_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.creditType] })],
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

// ─── BRANDED REACH SUBSCRIPTIONS (Scale add-on, $49/mo) ─────────────────────

// ─── SCHEDULED DELIVERY REPORTS ─────────────────────────────────────────────

export const scheduledReports = pgTable(
  'scheduled_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    frequency: text('frequency').notNull(), // 'weekly' | 'monthly'
    format: text('format').notNull().default('csv'), // 'csv' | 'pdf'
    recipientEmails: jsonb('recipient_emails').notNull().default([]),
    nextSendAt: timestamp('next_send_at', { withTimezone: true }).notNull(),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('scheduled_reports_org_idx').on(t.orgId), index('scheduled_reports_next_send_idx').on(t.nextSendAt)],
);

// ─── BRANDED REACH SUBSCRIPTIONS (Scale add-on, $49/mo) ─────────────────────

// ─── COMPLIANCE: DSAR ───────────────────────────────────────────────────────

export const dsarRequests = pgTable('dsar_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
  subjectEmail: text('subject_email').notNull(),
  requestType: text('request_type').notNull(), // 'export' | 'delete'
  status: text('status').notNull().default('pending'), // 'pending'|'processing'|'completed'|'failed'
  downloadUrl: text('download_url'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── COMPLIANCE: LEGAL HOLDS ─────────────────────────────────────────────────

export const legalHolds = pgTable('legal_holds', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  holdFrom: timestamp('hold_from', { withTimezone: true }),
  holdTo: timestamp('hold_to', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  active: boolean('active').notNull().default(true),
  recordCount: integer('record_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  releasedBy: uuid('released_by').references(() => users.id, { onDelete: 'set null' }),
});

export const legalHoldItems = pgTable('legal_hold_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  holdId: uuid('hold_id')
    .notNull()
    .references(() => legalHolds.id, { onDelete: 'cascade' }),
  itemType: text('item_type').notNull(), // 'announcement'|'conversation'|'partner'
  itemId: uuid('item_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── COMPLIANCE: SLA ─────────────────────────────────────────────────────────

export const slaConfigs = pgTable('sla_configs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => orgs.id, { onDelete: 'cascade' }),
  spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  responseTimeMinutes: integer('response_time_minutes').notNull().default(60),
  priority: text('priority').notNull().default('urgent'), // 'urgent'|'normal'|'low'|'all'
  breachAlertChannelIds: jsonb('breach_alert_channel_ids').notNull().default([]),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const slaBreaches = pgTable('sla_breaches', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  configId: uuid('config_id').references(() => slaConfigs.id, { onDelete: 'set null' }),
  conversationId: uuid('conversation_id').references(() => monitoredMessages.id, { onDelete: 'cascade' }),
  breachedAt: timestamp('breached_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  responseTimeMinutes: integer('response_time_minutes'),
  alertSent: boolean('alert_sent').notNull().default(false),
});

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

// ─── PARTNER CHANNEL PAUSES ──────────────────────────────────────────────────
export const partnerChannelPauses = pgTable(
  'partner_channel_pauses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    pausedAt: timestamp('paused_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.partnerId, t.channelId), index('partner_channel_pauses_partner_idx').on(t.partnerId)],
);

// ─── MESSAGE ARCHIVE ─────────────────────────────────────────────────────────
export const messageArchive = pgTable(
  'message_archive',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }).notNull().defaultNow(),
    s3Key: text('s3_key'),
    payload: jsonb('payload').notNull(),
    tamperHash: text('tamper_hash').notNull(),
  },
  (t) => [index('message_archive_org_idx').on(t.orgId), index('message_archive_ann_idx').on(t.announcementId)],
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

export const announcementAcksRelations = relations(announcementAcks, ({ one }) => ({
  partner: one(partners, { fields: [announcementAcks.partnerId], references: [partners.id] }),
}));

// ── managed_bot_requests ─────────────────────────────────────────────────────
// Customer requests for ChannelOps team to create a custom-named Telegram bot.

export const managedBotRequests = pgTable(
  'managed_bot_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull().default('telegram'),
    botDisplayName: text('bot_display_name').notNull(),
    botUsername: text('bot_username').notNull(),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('pending'),
    encryptedToken: text('encrypted_token'),
    channelId: uuid('channel_id'),
    adminNotes: text('admin_notes').notNull().default(''),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('managed_bot_requests_org_idx').on(t.orgId),
    index('managed_bot_requests_status_idx').on(t.status, t.requestedAt),
  ],
);

// ── blog_posts ────────────────────────────────────────────────────────────────

export const blogPosts = pgTable(
  'blog_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    excerpt: text('excerpt'),
    contentHtml: text('content_html').notNull().default(''),
    authorName: text('author_name').notNull().default('ChannelOps Team'),
    status: text('status').notNull().default('draft'),
    featured: boolean('featured').notNull().default(false),
    featuredImageUrl: text('featured_image_url'),
    tags: text('tags').array().notNull().default([]),
    readTimeMinutes: integer('read_time_minutes').notNull().default(3),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('blog_posts_status_published_idx').on(t.status, t.publishedAt)],
);
export type BlogPost = typeof blogPosts.$inferSelect;
export type NewBlogPost = typeof blogPosts.$inferInsert;

// ── org_email_domains ─────────────────────────────────────────────────────────
// One row per sending domain per org. The first registered becomes primary.

export const orgEmailDomains = pgTable(
  'org_email_domains',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    domain: text('domain').notNull(),
    resendDomainId: text('resend_domain_id'),
    provider: text('provider').notNull().default('resend'),
    providerDomainId: text('provider_domain_id'),
    receivingStatus: text('receiving_status').notNull().default('off'),
    receivingProvider: text('receiving_provider'),
    replySubdomain: text('reply_subdomain'),
    replyProviderDomainId: text('reply_provider_domain_id'),
    status: text('status').notNull().default('pending'),
    fromName: text('from_name').notNull().default(''),
    fromAddress: text('from_address').notNull().default(''),
    dnsRecords: jsonb('dns_records'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('org_email_domains_org_domain_uniq').on(t.orgId, t.domain),
    index('org_email_domains_org_idx').on(t.orgId, t.createdAt),
  ],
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
    index('email_threads_space_idx')
      .on(t.spaceId)
      .where(sql`${t.spaceId} is not null`),
    index('email_threads_announcement_idx')
      .on(t.announcementId)
      .where(sql`${t.announcementId} is not null`),
    index('email_threads_reminder_idx')
      .on(t.reminderId)
      .where(sql`${t.reminderId} is not null`),
    index('email_threads_channel_idx')
      .on(t.channelId)
      .where(sql`${t.channelId} is not null`),
  ],
);

export const inboundEmails = pgTable(
  'inbound_emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').references(() => spaces.id, { onDelete: 'set null' }),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => emailThreads.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerMessageId: text('provider_message_id').notNull(),
    messageId: text('message_id'),
    fromAddress: text('from_address').notNull(),
    fromMatchesRecipient: boolean('from_matches_recipient').notNull(),
    automatic: boolean('automatic').notNull(),
    senderUnverified: boolean('sender_unverified').notNull().default(false),
    subject: text('subject').notNull().default(''),
    bodyText: text('body_text').notNull().default(''),
    quotedText: text('quoted_text').notNull().default(''),
    status: text('status').notNull().default('received'),
    monitoredMessageId: uuid('monitored_message_id').references(() => monitoredMessages.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('inbound_emails_provider_message_uniq').on(t.provider, t.providerMessageId),
    index('inbound_emails_thread_idx').on(t.threadId, t.receivedAt),
    index('inbound_emails_org_idx').on(t.orgId, t.receivedAt.desc()),
    index('inbound_emails_space_idx')
      .on(t.spaceId)
      .where(sql`${t.spaceId} is not null`),
  ],
);

export const inboundEmailAttachments = pgTable(
  'inbound_email_attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    inboundEmailId: uuid('inbound_email_id')
      .notNull()
      .references(() => inboundEmails.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    contentType: text('content_type').notNull().default('application/octet-stream'),
    size: integer('size').notNull().default(0),
    r2Key: text('r2_key'),
    providerAttachmentId: text('provider_attachment_id'),
    scan: text('scan').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('inbound_email_attachments_email_idx').on(t.inboundEmailId),
    uniqueIndex('inbound_email_attachments_provider_uniq').on(t.inboundEmailId, t.providerAttachmentId),
  ],
);

export const inboundEmailRejections = pgTable(
  'inbound_email_rejections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').notNull(),
    providerMessageId: text('provider_message_id').notNull(),
    reason: text('reason').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('inbound_email_rejections_message_uniq').on(t.provider, t.providerMessageId),
    index('inbound_email_rejections_received_idx').on(t.receivedAt.desc()),
  ],
);
