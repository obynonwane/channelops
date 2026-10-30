import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { eq } from 'drizzle-orm';
import { runMigrations } from './db/index.js';
import { getAuth } from './auth.js';
import { getDb } from './database.js';
import { users, orgs, decryptSecret } from './db/index.js';
import { healthRoute } from './routes/health.js';
import { slackRoute } from './routes/connectors/slack.js';
import { telegramRoute } from './routes/connectors/telegram.js';
import { discordRoute } from './routes/connectors/discord.js';
import { channelsRoute } from './routes/channels.js';
import { announcementsRoute } from './routes/announcements.js';
import { spacesRoute } from './routes/spaces.js';
import { remindersRoute } from './routes/reminders.js';
import { statsRoute } from './routes/stats.js';
import { teamRoute } from './routes/team.js';
import { inviteRoute } from './routes/invite.js';
import { securityRoute } from './routes/security.js';
import { scimRoute } from './routes/scim.js';
import { samlRoute } from './routes/saml.js';
import { partnersRoute } from './routes/partners.js';
import { apiKeysRoute } from './routes/api-keys.js';
import { conversationsRoute } from './routes/conversations.js';
import { agentTriggersRoute } from './routes/agent-triggers.js';
import { webhooksRoute } from './routes/webhooks.js';
import { emailRoute } from './routes/connectors/email.js';
import { whatsappRoute } from './routes/connectors/whatsapp.js';
import { teamsRoute } from './routes/connectors/teams.js';
import { smsRoute } from './routes/connectors/sms.js';
import { lineRoute } from './routes/connectors/line.js';
import { viberRoute } from './routes/connectors/viber.js';
import { googleChatRoute } from './routes/connectors/google-chat.js';
import { mattermostRoute } from './routes/connectors/mattermost.js';
import { rocketchatRoute } from './routes/connectors/rocketchat.js';
import { suppressionRoute } from './routes/suppression.js';
import { exportRoute } from './routes/export.js';
import { aiRoute } from './routes/ai.js';
import { auditRoute } from './routes/audit.js';
import { routingRulesRoute } from './routes/routing-rules.js';
import { notificationPreferencesRoute } from './routes/notification-preferences.js';
import { labelsRoute } from './routes/labels.js';
import { inboundWebhooksRoute } from './routes/inbound-webhooks.js';
import { endpointMonitorsRoute } from './routes/endpoint-monitors.js';
import { brandingRoute } from './routes/branding.js';
import { emergencyStopRoute } from './routes/emergency-stop.js';
import { announcementTemplatesRoute } from './routes/announcement-templates.js';
import { linkTrackingRoute } from './routes/link-tracking.js';
import { resendWebhookRoute } from './routes/resend-webhook.js';
import { unsubscribeRoute } from './routes/unsubscribe.js';
import { billingRoute, stripeWebhookRoute } from './routes/billing.js';
import { crmRoute } from './routes/crm.js';
import { adminRoute, handleAdminAuthLogin, handleAdminAuthVerify, handleAdminAuthStatus, handleAdminAuthSetupGet, handleAdminAuthSetupPost, handleAdminAuthForgot, handleAdminAuthResetGet, handleAdminAuthResetPost } from './routes/admin.js';
import { ackRoute } from './routes/ack.js';
import { portalRoute } from './routes/portal.js';
import { approvalAvailabilityRoute } from './routes/approval-availability.js';
import { mcpRoute } from './routes/mcp.js';
import { askRoute } from './routes/ask.js';
import { importRoute } from './routes/import.js';
import { analyticsRoute } from './routes/analytics.js';
import { searchRoute } from './routes/search.js';
import { campaignsRoute } from './routes/campaigns.js';
import { rateLimit } from './middleware/rate-limit.js';
import { personalizationRoute } from './routes/personalization.js';
import { onboardingRoute } from './routes/onboarding.js';
import { whatsappTemplatesRoute } from './routes/whatsapp-templates.js';
import { whatsappProfileRoute } from './routes/whatsapp-profile.js';
import { langVariantsRouter, partnerLanguageRouter } from './routes/lang-variants.js';
import { byokRouter } from './routes/byok.js';
import { brandedReachRoute } from './routes/branded-reach.js';
import { smsRegistrationRoute } from './routes/sms-registration.js';
import { presenceRoute } from './routes/presence.js';
import { attachmentsRoute } from './routes/attachments.js';
import { scheduledReportsRoute } from './routes/scheduled-reports.js';
import { dsarRoute } from './routes/dsar.js';
import { legalHoldRoute } from './routes/legal-hold.js';
import { slaRoute } from './routes/sla.js';
import { archiveRoute } from './routes/archive.js';
import { pushRoute } from './routes/push.js';
import { statusRoute } from './routes/status.js';
import { monitorRulesRoute } from './routes/monitor-rules.js';
import { ackEscalationRoute } from './routes/ack-escalation.js';
import { ackConfigRoute } from './routes/ack-config.js';
import { monitorPartnerMappingsRoute } from './routes/monitor-partner-mappings.js';
import { ingestMessage } from './services/monitoring.js';
import { platformConnections } from './db/index.js';
import crypto from 'node:crypto';

const app = new Hono();

// Global error handler — catches any unhandled throw in any route
app.onError((err, c) => {
  console.error('[ERROR]', c.req.method, c.req.url, err);
  return c.json({ error: 'Internal server error' }, 500);
});

app.use(cors({
  origin: [
    process.env['APP_URL'] ?? 'http://localhost:3000',
    'http://localhost:3000',
    'http://localhost:3001',
  ],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  credentials: true,
}));
app.use(logger());
app.use(rateLimit(120)); // 120 req/min global

// ── SSO-only enforcement ─────────────────────────────────────────────────────
// Intercept email/password sign-in before BA handles it.
// If the user's org has sso_only = true, reject the request immediately.
app.post('/api/auth/sign-in/email', async (c, next) => {
  try {
    const body = await c.req.json<{ email?: string }>();
    if (body.email) {
      const db = getDb();
      const user = await db.query.users.findFirst({ where: eq(users.email, body.email) });
      if (user?.orgId) {
        const org = await db.query.orgs.findFirst({ where: eq(orgs.id, user.orgId) });
        if (org?.ssoOnly) {
          return c.json(
            { message: 'This workspace requires sign-in via SSO. Use the SSO button or contact your administrator.' },
            403,
          );
        }
      }
    }
  } catch {
    // If body parsing fails just let BA handle it
  }
  await next();
});

// Stricter rate limit on auth endpoints (10 req/min)
app.use('/api/auth/sign-in/**', rateLimit(10));
app.use('/api/auth/sign-up/**', rateLimit(10));

// Better Auth — handles /api/auth/* (sign-in, sign-up, session, MFA, etc.)
app.on(['GET', 'POST'], '/api/auth/**', c => {
  const auth = getAuth();
  return auth.handler(c.req.raw);
});

// Health check
app.route('/health', healthRoute);

// Connector OAuth flows + channel management
app.route('/api/connectors/slack', slackRoute);
app.route('/api/connectors/telegram', telegramRoute);
app.route('/api/connectors/discord', discordRoute);
app.route('/api/connectors/email', emailRoute);
app.route('/api/connectors/teams', teamsRoute);
app.route('/api/connectors/whatsapp', whatsappRoute);
app.route('/api/connectors/sms', smsRoute);
app.route('/api/connectors/line', lineRoute);
app.route('/api/connectors/viber', viberRoute);
app.route('/api/connectors/google-chat', googleChatRoute);
app.route('/api/connectors/mattermost', mattermostRoute);
app.route('/api/connectors/rocketchat', rocketchatRoute);

// ── Telegram inbound webhook ────────────────────────────────────────────────
// Telegram posts updates here. The :token segment lets us identify the bot/connection.
app.post('/webhooks/telegram/:token', async c => {
  const botToken = c.req.param('token');
  const update = await c.req.json() as Record<string, unknown>;
  const db = getDb();

  // Only handle text messages
  const message = update['message'] as Record<string, unknown> | undefined;
  if (!message || typeof message['text'] !== 'string') return c.json({ ok: true });

  const text = message['text'] as string;
  const chat = message['chat'] as Record<string, unknown> | undefined;
  const from = message['from'] as Record<string, unknown> | undefined;
  const chatId = String(chat?.['id'] ?? '');
  const msgId = String(message['message_id'] ?? '');

  // Find the platformConnection by matching bot token in meta
  const allConnections = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'telegram'),
  });

  for (const conn of allConnections) {
    const meta = conn.meta as Record<string, string> | null;
    if (!meta?.['token']) continue;
    try {
      const decrypted = decryptSecret(meta['token']);
      if (decrypted !== botToken) continue;
    } catch {
      continue;
    }

    await ingestMessage(db, {
      orgId: conn.orgId,
      platform: 'telegram',
      externalChannelId: chatId,
      externalMsgId: msgId,
      senderId: String(from?.['id'] ?? ''),
      senderName: [from?.['first_name'], from?.['last_name']].filter(Boolean).join(' ') || String(from?.['username'] ?? ''),
      body: text,
    });
    break;
  }

  return c.json({ ok: true });
});

// ── Slack Events API ─────────────────────────────────────────────────────────
// Slack posts events here. The team_id in the payload identifies the connection.
// Requires SLACK_SIGNING_SECRET env var for signature verification.
app.post('/webhooks/slack/events', async c => {
  const signingSecret = process.env['SLACK_SIGNING_SECRET'];
  const rawBody = await c.req.text();

  if (signingSecret) {
    const timestamp = c.req.header('x-slack-request-timestamp') ?? '';
    const slackSig = c.req.header('x-slack-signature') ?? '';
    const fiveMin = 5 * 60;
    if (Math.abs(Date.now() / 1000 - parseInt(timestamp, 10)) > fiveMin) {
      return c.json({ error: 'Request too old' }, 400);
    }
    const baseString = `v0:${timestamp}:${rawBody}`;
    const expected = 'v0=' + crypto.createHmac('sha256', signingSecret).update(baseString).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(slackSig))) {
      return c.json({ error: 'Invalid signature' }, 401);
    }
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;

  // URL verification challenge
  if (payload['type'] === 'url_verification') {
    return c.json({ challenge: payload['challenge'] });
  }

  if (payload['type'] !== 'event_callback') return c.json({ ok: true });

  const event = payload['event'] as Record<string, unknown> | undefined;
  if (!event || event['type'] !== 'message' || event['subtype']) {
    // Ignore bot messages, edits, etc.
    return c.json({ ok: true });
  }

  const teamId = String(payload['team_id'] ?? '');
  const channelId = String(event['channel'] ?? '');
  const text = String(event['text'] ?? '');
  const userId = String(event['user'] ?? '');
  const ts = String(event['ts'] ?? '');

  if (!text || !channelId) return c.json({ ok: true });

  const db = getDb();
  // Resolve team_id to the right platformConnection
  const slackConnections = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'slack'),
  });
  const match = slackConnections.find(conn => {
    const meta = conn.meta as Record<string, string> | null;
    return meta?.['teamId'] === teamId;
  });

  if (match) {
    await ingestMessage(db, {
      orgId: match.orgId,
      platform: 'slack',
      externalChannelId: channelId,
      externalMsgId: ts,
      senderId: userId,
      body: text,
    });
  }

  // Ack immediately (Slack requires < 3s)
  return c.json({ ok: true });
});

// Core product routes
app.route('/api/spaces', spacesRoute);
app.route('/api/channels', channelsRoute);
app.route('/api/announcements', announcementsRoute);
app.route('/api/reminders', remindersRoute);
app.route('/api/stats', statsRoute);
app.route('/api/team', teamRoute);
app.route('/api/partners', partnersRoute);
app.route('/api/conversations', conversationsRoute);
app.route('/api/agent-triggers', agentTriggersRoute);
app.route('/api/webhooks', webhooksRoute);
app.route('/api/suppression', suppressionRoute);
app.route('/api/export', exportRoute);
app.route('/api/ai', aiRoute);
app.route('/api/audit', auditRoute);
app.route('/api/invite', inviteRoute);
app.route('/api/security', securityRoute);
app.route('/api/api-keys', apiKeysRoute);
app.route('/api/auth/saml', samlRoute);
app.route('/scim/v2/Users', scimRoute);
app.route('/api/routing-rules', routingRulesRoute);
app.route('/api/notification-preferences', notificationPreferencesRoute);
app.route('/api/labels', labelsRoute);
app.route('/api/inbound-webhooks', inboundWebhooksRoute);
app.route('/api/endpoint-monitors', endpointMonitorsRoute);
app.route('/api/branding', brandingRoute);
app.route('/api/emergency-stop', emergencyStopRoute);
app.route('/api/announcement-templates', announcementTemplatesRoute);

app.route('/api/mcp', mcpRoute);
app.route('/api/analytics', analyticsRoute);
app.route('/api/search', searchRoute);
app.route('/api/campaigns', campaignsRoute);
app.route('/api/personalization', personalizationRoute);
app.route('/api/billing', billingRoute);
app.route('/api/crm', crmRoute);
app.route('/api/approval-availability', approvalAvailabilityRoute);
app.route('/api/ask', askRoute);
app.route('/api/import', importRoute);
app.route('/api/onboarding', onboardingRoute);
app.route('/api/whatsapp', whatsappTemplatesRoute);
app.route('/api/whatsapp', whatsappProfileRoute);
app.route('/api/announcements', langVariantsRouter);
app.route('/api/partners', partnerLanguageRouter);
app.route('/api/settings/byok', byokRouter);
app.route('/api/settings/branded-reach', brandedReachRoute);
app.route('/api/sms/registration', smsRegistrationRoute);
app.route('/api/presence', presenceRoute);
app.route('/api/attachments', attachmentsRoute);
app.route('/api/scheduled-reports', scheduledReportsRoute);
app.route('/api/dsar', dsarRoute);
app.route('/api/legal-holds', legalHoldRoute);
app.route('/api/sla', slaRoute);
app.route('/api/archive', archiveRoute);
app.route('/api/push', pushRoute);
app.route('/api/monitors', monitorRulesRoute);
app.route('/api/monitors', monitorPartnerMappingsRoute);
app.route('/api/announcements', ackEscalationRoute);
app.route('/api/announcements', ackConfigRoute);

// Public status endpoint (no auth required)
app.route('/api/status', statusRoute);

// API versioning — /v1/... mirrors /api/... for external API consumers
// Webhooks, auth, admin, and internal routes are intentionally excluded from /v1
app.route('/v1/spaces', spacesRoute);
app.route('/v1/channels', channelsRoute);
app.route('/v1/announcements', announcementsRoute);
app.route('/v1/reminders', remindersRoute);
app.route('/v1/partners', partnersRoute);
app.route('/v1/conversations', conversationsRoute);
app.route('/v1/campaigns', campaignsRoute);
app.route('/v1/labels', labelsRoute);
app.route('/v1/routing-rules', routingRulesRoute);
app.route('/v1/team', teamRoute);
app.route('/v1/audit', auditRoute);
app.route('/v1/export', exportRoute);
app.route('/v1/analytics', analyticsRoute);
app.route('/v1/announcement-templates', announcementTemplatesRoute);
app.route('/v1/push', pushRoute);
app.route('/v1/status', statusRoute);

// Public routes (no auth): link tracking, ack confirmation, webhooks, unsubscribe
app.route('/c', linkTrackingRoute);
app.route('/ack', ackRoute);
app.route('/api/unsubscribe', unsubscribeRoute);
app.route('/webhooks', resendWebhookRoute);
app.route('/webhooks/stripe', stripeWebhookRoute);
app.get('/admin/auth/status', handleAdminAuthStatus);
app.get('/admin/auth/setup', handleAdminAuthSetupGet);
app.post('/admin/auth/setup', handleAdminAuthSetupPost);
app.post('/admin/auth/login', handleAdminAuthLogin);
app.post('/admin/auth/verify', handleAdminAuthVerify);
app.post('/admin/auth/forgot', handleAdminAuthForgot);
app.get('/admin/auth/reset', handleAdminAuthResetGet);
app.post('/admin/auth/reset', handleAdminAuthResetPost);
app.route('/admin', adminRoute);
app.route('/api/portal', portalRoute);  // public — no orgContext

// ── Internal: Next.js middleware calls this to resolve a custom domain → org ───
app.get('/api/internal/org-by-domain', async c => {
  const domain = c.req.query('domain');
  if (!domain) return c.json({ error: 'domain required' }, 400);

  const db = getDb();
  const { orgs } = await import('./db/index.js');
  const { eq, and } = await import('drizzle-orm');

  const org = await db.query.orgs.findFirst({
    where: and(eq(orgs.customDomain, domain), eq(orgs.customDomainVerified, true)),
    columns: { id: true, name: true, displayName: true, logoUrl: true, plan: true },
  });

  if (!org) return c.json({ error: 'not found' }, 404);

  return c.json({
    orgId: org.id,
    branding: {
      appName: org.displayName ?? org.name,
      logoUrl: org.logoUrl,
    },
  });
});

async function start(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  if (!process.env['BETTER_AUTH_SECRET']) {
    throw new Error('BETTER_AUTH_SECRET is required — all user sessions will be invalid without it');
  }
  if (process.env['BETTER_AUTH_SECRET'] === 'change-me-to-a-32-char-random-string') {
    console.warn('[WARN] BETTER_AUTH_SECRET is using the default placeholder value — change it before deploying');
  }
  if (!process.env['REDIS_URL']) {
    console.warn('[WARN] REDIS_URL not set — BullMQ will attempt to connect to redis://localhost:6379');
  }

  console.log('running migrations...');
  await runMigrations(databaseUrl, 'up');

  const port = Number(process.env['PORT'] ?? 3001);
  serve({ fetch: app.fetch, port }, () => {
    console.log(`api listening on port ${port}`);
  });
}

start().catch(err => {
  console.error('failed to start:', err);
  process.exit(1);
});
