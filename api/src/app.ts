import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { eq } from 'drizzle-orm';
import { getAuth, bootstrapNewUser } from './auth.js';
import { getDb } from './database.js';
import { users, orgs } from './db/index.js';
import { healthRoute } from './routes/health.js';
import { smokeRoute } from './routes/smoke.js';
import { slackRoute } from './routes/connectors/slack.js';
import { telegramRoute } from './routes/connectors/telegram.js';
import { telegramBringRoute } from './routes/connectors/telegram-bring.js';
import { discordRoute } from './routes/connectors/discord.js';
import { channelsRoute } from './routes/channels.js';
import { channelPickerRoute } from './routes/channel-picker.js';
import { audiencesRoute } from './routes/audiences.js';
import { announcementsRoute } from './routes/announcements.js';
import { spacesRoute } from './routes/spaces.js';
import { spaceJoinRequestsRoute } from './routes/space-join-requests.js';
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
import { pricingRoute } from './routes/pricing.js';
import { subscriptionRoute } from './routes/subscription.js';
import { billingWebhookRoute } from './routes/billing-webhook.js';
import { internalBillingRoute } from './routes/internal-billing.js';
import { internalCreditsRoute } from './routes/internal-credits.js';
import { emailRoute } from './routes/connectors/email.js';
import { whatsappRoute } from './routes/connectors/whatsapp.js';
import { whatsappLinkedRoute } from './routes/connectors/whatsapp-linked.js';
import { teamsRoute } from './routes/connectors/teams.js';
import { smsRoute } from './routes/connectors/sms.js';
import { lineRoute } from './routes/connectors/line.js';
import { viberRoute } from './routes/connectors/viber.js';
import { googleChatRoute } from './routes/connectors/google-chat.js';
import { mattermostRoute, handleMattermostInbound } from './routes/connectors/mattermost.js';
import { rocketchatRoute, handleRocketchatInbound } from './routes/connectors/rocketchat.js';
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
import { emailDomainsRoute } from './routes/email-domains.js';
import { inboundEmailRoute } from './routes/inbound-email.js';
import { emergencyStopRoute } from './routes/emergency-stop.js';
import { announcementTemplatesRoute } from './routes/announcement-templates.js';
import { emailDesignsRoute } from './routes/email-designs.js';
import { emailImagesRoute } from './routes/email-images.js';
import { emailSignatureRoute } from './routes/email-signature.js';
import { linkTrackingRoute } from './routes/link-tracking.js';
import { emailWebhookRoute } from './routes/email-webhook.js';
import { resendWebhookRoute } from './routes/resend-webhook.js';
import { unsubscribeRoute } from './routes/unsubscribe.js';
import { managedBotsRoute } from './routes/managed-bots.js';
import { connectionsRoute } from './routes/connections.js';
import { blogRoute } from './routes/blog.js';
import { crmRoute } from './routes/crm.js';
import {
  adminRoute,
  handleAdminAuthLogin,
  handleAdminAuthVerify,
  handleAdminAuthStatus,
  handleAdminAuthSetupGet,
  handleAdminAuthSetupPost,
  handleAdminAuthForgot,
  handleAdminAuthResetGet,
  handleAdminAuthResetPost,
  handleAdminAuthLogout,
} from './routes/admin.js';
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
import { blockTwoFactorOffWhenRequired } from './middleware/two-factor-guard.js';

let _globalRpm = 120;
let _authRpm = 10;
export function setRateLimits(globalRpm: number, authRpm: number): void {
  _globalRpm = globalRpm;
  _authRpm = authRpm;
}
import { personalizationRoute } from './routes/personalization.js';
import { onboardingRoute } from './routes/onboarding.js';
import { whatsappTemplatesRoute } from './routes/whatsapp-templates.js';
import { whatsappProfileRoute } from './routes/whatsapp-profile.js';
import { langVariantsRouter, partnerLanguageRouter } from './routes/lang-variants.js';
import { byokRouter } from './routes/byok.js';
import { brandedReachRoute } from './routes/branded-reach.js';
import { smsRegistrationRoute } from './routes/sms-registration.js';
import { smsNumberRoute } from './routes/sms-numbers.js';
import { creditsRoute } from './routes/credits.js';
import { presenceRoute } from './routes/presence.js';
import { attachmentsRoute } from './routes/attachments.js';
import { scheduledReportsRoute } from './routes/scheduled-reports.js';
import { dsarRoute } from './routes/dsar.js';
import { legalHoldRoute } from './routes/legal-hold.js';
import { slaRoute } from './routes/sla.js';
import { archiveRoute } from './routes/archive.js';
import { pushRoute } from './routes/push.js';
import { statusRoute } from './routes/status.js';
import { handleTeamsInvoke, TEAMS_ACK_MESSAGES } from './services/teams-ack.js';
import { monitorRulesRoute } from './routes/monitor-rules.js';
import { ackEscalationRoute } from './routes/ack-escalation.js';
import { announcementRecipientsRoute } from './routes/announcement-recipients.js';
import { announcementFieldsRoute } from './routes/announcement-fields.js';
import { ackConfigRoute } from './routes/ack-config.js';
import { monitorPartnerMappingsRoute } from './routes/monitor-partner-mappings.js';
import { meRoute } from './routes/me.js';
import { ingestMessage } from './services/monitoring.js';
import { platformConnections } from './db/index.js';
import crypto from 'node:crypto';
import { publicBrandingRoute } from './routes/public-branding.js';
import { webAppUrl } from './lib/web-url.js';

const app = new Hono();

// Global error handler — catches any unhandled throw in any route
app.onError((err, c) => {
  console.error('[ERROR]', c.req.method, c.req.url, err);
  return c.json({ error: 'Internal server error' }, 500);
});

app.use(
  cors({
    origin: [
      process.env['APP_URL'] ?? 'http://localhost:3000',
      webAppUrl(),
      process.env['ADMIN_APP_URL'] ?? 'http://localhost:3002',
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
    ],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'X-Admin-Email'],
    credentials: true,
  }),
);
app.use(logger());
app.use(rateLimit(() => _globalRpm)); // rpm controlled via system_settings

// Rate-limit sign-up before the interceptor so it applies to all sign-up paths.
// (The sign-in rate limit stays below at line ~175 because the sign-in interceptor
// always calls next(), so ordering doesn't matter there.)
app.use(
  '/api/auth/sign-up/*',
  rateLimit(() => _authRpm),
);

// ── Sign-up: compute name + synchronous bootstrap ────────────────────────────
// 1. Compute name from firstName + lastName when the client omits it.
// 2. Forward to BA via a fresh Request (clean body stream, avoids next()-path
//    issues where BA's async hook can race with waitForAppUser in tests).
// 3. After BA returns 200, call bootstrapNewUser() synchronously so the users/
//    org/space rows are committed BEFORE the HTTP response reaches the client.
//    The BA after-hook also calls bootstrapNewUser() as a fallback for social
//    auth; it's a no-op if the users row already exists.
app.post('/api/auth/sign-up/email', async (c) => {
  try {
    const body = (await c.req.raw.clone().json()) as Record<string, unknown>;
    const firstName = typeof body['firstName'] === 'string' ? body['firstName'].trim() : '';
    const lastName = typeof body['lastName'] === 'string' ? body['lastName'].trim() : '';
    let finalBody = body;
    if ((firstName || lastName) && !body['name']) {
      const computedName = `${firstName} ${lastName}`.trim() || 'User';
      finalBody = { ...body, name: computedName };
    }
    const newRequest = new Request(c.req.raw.url, {
      method: 'POST',
      headers: c.req.raw.headers,
      body: JSON.stringify(finalBody),
    });
    const response = await getAuth().handler(newRequest);
    if (response.ok) {
      try {
        const responseData = (await response.clone().json()) as { user?: { id: string; email: string; name: string } };
        const { user } = responseData;
        if (user?.id) {
          await bootstrapNewUser({ id: user.id, email: user.email, name: user.name }, firstName, lastName);
        }
      } catch {
        /* ignore — hook fallback will cover it */
      }
    }
    return response;
  } catch {
    return getAuth().handler(c.req.raw);
  }
});

// ── SSO-only enforcement ─────────────────────────────────────────────────────
app.post('/api/auth/sign-in/email', async (c, next) => {
  try {
    // Clone the raw request before reading the body so the original stream
    // remains unconsumed for BA's better-call router (which calls request.clone()).
    const body = (await c.req.raw.clone().json()) as { email?: string };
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

// Stricter rate limit on sign-in — sign-up rate limit is registered before its interceptor above.
app.use(
  '/api/auth/sign-in/*',
  rateLimit(() => _authRpm),
);

// Starting a SAML sign-in writes a database row, so it gets the same limit as password sign-in.
app.use(
  '/api/auth/saml/login/*',
  rateLimit(() => _authRpm),
);

app.use(
  '/api/security/sso/test',
  rateLimit(() => _authRpm),
);

// A reply that fails its signature can make the api read the provider's metadata address, so the return step is limited too.
app.use(
  '/api/auth/saml/callback/*',
  rateLimit(() => _authRpm),
);

// SAML sign-in. Mounted before Better Auth's /api/auth/* catch-all, which would otherwise answer these paths first.
app.route('/api/auth/saml', samlRoute);

app.post('/api/auth/two-factor/disable', blockTwoFactorOffWhenRequired);

// Better Auth — handles /api/auth/* (sign-in, sign-up, session, MFA, etc.)
app.on(['GET', 'POST'], '/api/auth/*', (c) => {
  const auth = getAuth();
  return auth.handler(c.req.raw);
});

// Health check
app.route('/health', healthRoute);
app.route('/internal/smoke', smokeRoute); // 404 unless SMOKE_TEST_ENABLED=true

// Public platform name for the web app. Not /api/branding: that path is the signed-in org branding settings.
app.route('/api/public/branding', publicBrandingRoute);

// Connector OAuth flows + channel management
app.route('/api/connectors/slack', slackRoute);
app.route('/api/connectors/telegram/bring', telegramBringRoute);
app.route('/api/connectors/telegram', telegramRoute);
app.route('/api/connectors/discord', discordRoute);
app.route('/api/connectors/email', emailRoute);
app.route('/api/connectors/teams', teamsRoute);
app.route('/api/connectors/whatsapp', whatsappRoute);
app.route('/api/connectors/whatsapp-linked', whatsappLinkedRoute);
app.route('/api/connectors/sms', smsRoute);
app.route('/api/connectors/line', lineRoute);
app.route('/api/connectors/viber', viberRoute);
app.route('/api/connectors/google-chat', googleChatRoute);
app.route('/api/connectors/mattermost', mattermostRoute);
app.route('/api/connectors/rocketchat', rocketchatRoute);

// ── Telegram inbound webhook — single shared bot, handled in telegramRoute ───
// Read body as text first — passing a ReadableStream requires duplex:'half' in Node.js undici.
app.post('/webhooks/telegram', async (c) => {
  const rawBody = await c.req.text();
  return telegramRoute.fetch(
    new Request('http://localhost/webhook', { method: 'POST', body: rawBody, headers: c.req.raw.headers }),
  );
});

// ── Telegram inbound webhook for an organisation's own bot ───────────────────
app.post('/webhooks/telegram/:connectionId', async (c) => {
  const rawBody = await c.req.text();
  return telegramRoute.fetch(
    new Request(`http://localhost/webhook/${c.req.param('connectionId')}`, {
      method: 'POST',
      body: rawBody,
      headers: c.req.raw.headers,
    }),
  );
});

// ── Slack Events API ─────────────────────────────────────────────────────────
app.post('/webhooks/slack/events', async (c) => {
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

  if (payload['type'] === 'url_verification') {
    return c.json({ challenge: payload['challenge'] });
  }

  if (payload['type'] !== 'event_callback') return c.json({ ok: true });

  const event = payload['event'] as Record<string, unknown> | undefined;
  if (!event || event['type'] !== 'message' || event['subtype']) {
    return c.json({ ok: true });
  }

  const teamId = String(payload['team_id'] ?? '');
  const channelId = String(event['channel'] ?? '');
  const text = String(event['text'] ?? '');
  const userId = String(event['user'] ?? '');
  const ts = String(event['ts'] ?? '');

  if (!text || !channelId) return c.json({ ok: true });

  const db = getDb();
  const slackConnections = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'slack'),
  });
  const match = slackConnections.find((conn) => {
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

  return c.json({ ok: true });
});

// ── Microsoft Teams Bot Framework inbound webhook ─────────────────────────────
// Receives activity events (message, invoke) from the Teams Bot Framework.
// Bot secret validation: TEAMS_BOT_SECRET env var (HMAC-SHA256 on body).
app.post('/webhooks/teams', async (c) => {
  const rawBody = await c.req.text();

  // Validate HMAC signature if bot secret is configured
  const botSecret = process.env['TEAMS_BOT_SECRET'];
  let signed = false;
  if (botSecret) {
    const authHeader = c.req.header('Authorization') ?? '';
    const match = authHeader.match(/^HMAC\s+(.+)$/i);
    if (match) {
      const expected = crypto.createHmac('sha256', Buffer.from(botSecret, 'base64')).update(rawBody).digest('base64');
      const given = Buffer.from(match[1] ?? '');
      if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(expected), given)) {
        return c.json({ error: 'Invalid HMAC signature' }, 401);
      }
      signed = true;
    }
  }

  let activity: Record<string, unknown>;
  try {
    activity = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  const activityType = activity['type'];

  if (botSecret && !signed && activityType !== 'invoke') {
    return c.json({ error: 'Missing HMAC signature' }, 401);
  }

  // Ack card button action (invoke) — Teams sends "invoke" for Adaptive Card actions
  if (activityType === 'invoke') {
    // A tap is believed only when it is signed: it names the channel it came from.
    const message = signed ? await handleTeamsInvoke(getDb(), activity) : TEAMS_ACK_MESSAGES.invalid;
    return c.json({ statusCode: 200, type: 'application/vnd.microsoft.activity.message', value: message });
  }

  // Regular message activity — route to monitoring
  if (activityType !== 'message') {
    return c.json({ ok: true });
  }

  const text = activity['text'] as string | undefined;
  const from = activity['from'] as Record<string, string> | undefined;
  const conversation = activity['conversation'] as Record<string, string> | undefined;
  const channelData = activity['channelData'] as Record<string, unknown> | undefined;

  if (!text || !conversation) return c.json({ ok: true });

  // Identify the Teams tenant + team from channel data
  const teamsChannelId =
    (channelData?.['teamsChannelId'] as string | undefined) ??
    (channelData?.['channel'] as Record<string, string> | undefined)?.['id'] ??
    '';
  const tenantId = (conversation['tenantId'] as string | undefined) ?? '';

  const db = getDb();
  // Find the platform connection for this Teams tenant
  const teamsConnections = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'teams'),
  });
  const match = teamsConnections.find((conn) => {
    const meta = conn.meta as Record<string, string> | null;
    // Match by tenantId (OAuth) or by channelId
    return (
      (meta?.['tenantId'] && meta['tenantId'] === tenantId) ||
      (teamsChannelId && meta?.['channelId'] === teamsChannelId)
    );
  });

  if (match) {
    // Use the Teams channel externalId (teamId:channelId format) for lookup
    const meta = match.meta as Record<string, string> | null;
    const externalChannelId =
      teamsChannelId || (meta?.['teamId'] && meta['channelId'] ? `${meta['teamId']}:${meta['channelId']}` : '');
    if (externalChannelId) {
      const teamsActivityId = activity['id'] as string | undefined;
      const teamsFromId = from?.['id'] as string | undefined;
      const teamsFromName = from?.['name'] as string | undefined;
      await ingestMessage(db, {
        orgId: match.orgId,
        platform: 'teams',
        externalChannelId,
        body: text,
        ...(teamsActivityId ? { externalMsgId: teamsActivityId } : {}),
        ...(teamsFromId ? { senderId: teamsFromId } : {}),
        ...(teamsFromName ? { senderName: teamsFromName } : {}),
      });
    }
  }

  return c.json({ ok: true });
});

// ── Google Chat inbound webhook / Pub-Sub push ────────────────────────────────
// Receives message events from Google Chat (via Pub/Sub push subscription or
// direct webhook). Google Chat signs requests with a bearer token from the
// service account; validate against GOOGLE_CHAT_WEBHOOK_AUDIENCE env var.
app.post('/webhooks/gchat', async (c) => {
  const rawBody = await c.req.text();

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  const eventType = event['type'] as string | undefined;

  // Card button click — ack action
  if (eventType === 'CARD_CLICKED') {
    const action = event['action'] as Record<string, unknown> | undefined;
    const params = action?.['parameters'] as Array<{ key: string; value: string }> | undefined;
    const ackToken = params?.find((p) => p.key === 'token')?.value;
    if (ackToken) {
      const appUrl = process.env['APP_URL'] ?? 'http://localhost:3001';
      await fetch(`${appUrl}/ack/${ackToken}`, { method: 'GET' }).catch(() => {});
    }
    return c.json({ text: 'Confirmation recorded. Thank you.' });
  }

  // Regular message
  if (eventType !== 'MESSAGE') {
    return c.json({ ok: true });
  }

  const message = event['message'] as Record<string, unknown> | undefined;
  const space = event['space'] as Record<string, unknown> | undefined;
  const sender = event['user'] as Record<string, unknown> | undefined;
  const text = message?.['text'] as string | undefined;
  const spaceName = space?.['name'] as string | undefined; // e.g. "spaces/AAABBB"

  if (!text || !spaceName) return c.json({ ok: true });

  const db = getDb();
  // Find the Google Chat connection for this space
  const gchatConnections = await db.query.platformConnections.findMany({
    where: eq(platformConnections.platform, 'google_chat'),
  });
  const match = gchatConnections.find((conn) => {
    const meta = conn.meta as Record<string, string> | null;
    return meta?.['spaceName'] === spaceName;
  });

  if (match) {
    // Convert spaceName to the externalId (SHA-256 hash, same as connector)
    const externalChannelId = crypto.createHash('sha256').update(spaceName).digest('hex').slice(0, 40);
    const gchatMsgId = message?.['name'] as string | undefined;
    const gchatSenderId = sender?.['name'] as string | undefined;
    const gchatSenderName = sender?.['displayName'] as string | undefined;
    await ingestMessage(db, {
      orgId: match.orgId,
      platform: 'google_chat',
      externalChannelId,
      body: text,
      ...(gchatMsgId ? { externalMsgId: gchatMsgId } : {}),
      ...(gchatSenderId ? { senderId: gchatSenderId } : {}),
      ...(gchatSenderName ? { senderName: gchatSenderName } : {}),
    });
  }

  return c.json({ ok: true });
});

// Core product routes
app.route('/api/me', meRoute);
app.route('/api/spaces', spaceJoinRequestsRoute);
app.route('/api/spaces', spacesRoute);
app.route('/api/channels', channelPickerRoute);
app.route('/api/channels', channelsRoute);
app.route('/api/audiences', audiencesRoute);
app.route('/api/announcements', announcementsRoute);
app.route('/api/reminders', remindersRoute);
app.route('/api/stats', statsRoute);
app.route('/api/team', teamRoute);
app.route('/api/partners', partnersRoute);
app.route('/api/conversations', conversationsRoute);
app.route('/api/agent-triggers', agentTriggersRoute);
app.route('/api/webhooks', webhooksRoute);
app.route('/api/pricing', pricingRoute);
app.route('/api/subscription', subscriptionRoute);
app.route('/webhooks/billing', billingWebhookRoute);
app.route('/internal/billing', internalBillingRoute);
app.route('/internal/credits', internalCreditsRoute);
app.route('/api/suppression', suppressionRoute);
app.route('/api/export', exportRoute);
app.route('/api/ai', aiRoute);
app.route('/api/audit', auditRoute);
app.route('/api/invite', inviteRoute);
app.route('/api/security', securityRoute);
app.route('/api/api-keys', apiKeysRoute);
app.route('/scim/v2/Users', scimRoute);
app.route('/api/routing-rules', routingRulesRoute);
app.route('/api/notification-preferences', notificationPreferencesRoute);
app.route('/api/labels', labelsRoute);
app.route('/api/inbound-webhooks', inboundWebhooksRoute);
app.route('/api/endpoint-monitors', endpointMonitorsRoute);
app.route('/api/branding', brandingRoute);
app.route('/api/email-domains', emailDomainsRoute);
app.route('/api/inbound-email', inboundEmailRoute);
app.route('/api/emergency-stop', emergencyStopRoute);
app.route('/api/announcement-templates', announcementTemplatesRoute);
app.route('/api/email-designs', emailDesignsRoute);
app.route('/api/email-images', emailImagesRoute);
app.route('/api/email-signature', emailSignatureRoute);

app.route('/api/mcp', mcpRoute);
app.route('/api/analytics', analyticsRoute);
app.route('/api/search', searchRoute);
app.route('/api/campaigns', campaignsRoute);
app.route('/api/personalization', personalizationRoute);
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
app.route('/api/credits', creditsRoute);
app.route('/api/sms/number', smsNumberRoute);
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
app.route('/api/announcements', announcementRecipientsRoute);
app.route('/api/announcements', announcementFieldsRoute);
app.route('/api/announcements', ackConfigRoute);

// Public status endpoint (no auth required)
app.route('/api/status', statusRoute);

// API versioning — /v1/... mirrors /api/... for external API consumers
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

// ── Mattermost outgoing webhook (inbound monitoring) ─────────────────────────
app.post('/webhooks/mattermost', async (c) => {
  const rawBody = await c.req.text();
  const accepted = await handleMattermostInbound(rawBody).catch((err) => {
    console.error('[webhooks/mattermost]', err);
    return true;
  });
  if (!accepted) return c.json({ error: 'Invalid webhook secret' }, 401);
  return c.text(''); // Mattermost expects an empty 200 response
});

// ── Rocket.Chat outgoing webhook (inbound monitoring) ─────────────────────────
app.post('/webhooks/rocketchat', async (c) => {
  const rawBody = await c.req.text();
  const accepted = await handleRocketchatInbound(rawBody).catch((err) => {
    console.error('[webhooks/rocketchat]', err);
    return true;
  });
  if (!accepted) return c.json({ error: 'Invalid webhook secret' }, 401);
  return c.json({ ok: true });
});

// Public routes (no auth): link tracking, ack confirmation, webhooks, unsubscribe
app.route('/c', linkTrackingRoute);
app.route('/ack', ackRoute);
app.route('/api/unsubscribe', unsubscribeRoute);
app.route('/webhooks', emailWebhookRoute);
app.route('/webhooks', resendWebhookRoute);
app.get('/admin/auth/status', handleAdminAuthStatus);
app.get('/admin/auth/setup', handleAdminAuthSetupGet);
app.post('/admin/auth/setup', handleAdminAuthSetupPost);
app.post('/admin/auth/login', handleAdminAuthLogin);
app.post('/admin/auth/verify', handleAdminAuthVerify);
app.post('/admin/auth/forgot', handleAdminAuthForgot);
app.get('/admin/auth/reset', handleAdminAuthResetGet);
app.post('/admin/auth/reset', handleAdminAuthResetPost);
app.post('/admin/auth/logout', handleAdminAuthLogout);
app.route('/admin', adminRoute);
app.route('/api/managed-bots', managedBotsRoute);
app.route('/api/connections', connectionsRoute);
app.route('/api/blog', blogRoute);
app.route('/api/portal', portalRoute); // public — no orgContext

// ── Internal: Next.js middleware calls this to resolve a custom domain → org ───
app.get('/api/internal/org-by-domain', async (c) => {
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

export { app };
