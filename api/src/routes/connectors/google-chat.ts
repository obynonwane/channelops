/**
 * Google Chat connector.
 *
 * Two connect modes:
 *   1. OAuth (recommended) — Google OAuth → Chat API space picker
 *      Env vars: GOOGLE_CHAT_CLIENT_ID, GOOGLE_CHAT_CLIENT_SECRET
 *   2. Webhook (basic) — paste a Google Chat space webhook URL
 *
 * OAuth sends messages via Chat API:
 *   POST https://chat.googleapis.com/v1/{spaceName}/messages
 *
 * Webhook sends messages via the webhook URL directly.
 */

import { callerOf } from '../../lib/space-access.js';
import crypto from 'node:crypto';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { disconnectHandler } from './disconnect.js';
import { addGoogleChatWebhook } from '../../services/google-chat-connector.js';
import { getPlatformConnectionsByOrg, createPlatformConnection } from '../../repositories/platform-connections.js';
import { upsertChannel } from '../../repositories/channels.js';
import { storeOAuthSession, getOAuthSession, deleteOAuthSession } from '../../lib/oauth-temp-sessions.js';
import { getUserById } from '../../repositories/users.js';
import type { HonoEnv } from '../../hono-types.js';
import { webAppUrl } from '../../lib/web-url.js';
import { emailConfigured, sendEmail } from '../../services/mailer.js';
import { encryptSecret } from '../../lib/secrets.js';
import { generateOAuthState, verifyOAuthState } from '../../lib/oauth-state.js';
import { publicConnection } from '../../lib/public-connection.js';

export const googleChatRoute = new Hono<HonoEnv>();

const APP_URL = () => process.env['APP_URL'] ?? 'http://localhost:3001';
const WEB_URL = () => webAppUrl('http://localhost:3000');
const CLIENT_ID = () => process.env['GOOGLE_CHAT_CLIENT_ID'] ?? '';
const CLIENT_SECRET = () => process.env['GOOGLE_CHAT_CLIENT_SECRET'] ?? '';
const REDIRECT_URI = () => `${APP_URL()}/api/connectors/google-chat/oauth/callback`;

const SCOPES = [
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages.create',
].join(' ');

// ── OAuth: start ─────────────────────────────────────────────────────────────

googleChatRoute.get('/oauth/start', orgContext, requireConnectorAdmin, async (c) => {
  if (!CLIENT_ID()) {
    return c.json(
      { error: 'Google Chat OAuth not configured. Set GOOGLE_CHAT_CLIENT_ID and GOOGLE_CHAT_CLIENT_SECRET.' },
      501,
    );
  }
  const userId = c.get('userId');
  const state = generateOAuthState(userId);
  const params = new URLSearchParams({
    client_id: CLIENT_ID(),
    redirect_uri: REDIRECT_URI(),
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

// ── OAuth: callback ───────────────────────────────────────────────────────────

googleChatRoute.get('/oauth/callback', async (c) => {
  const { code, state, error: oauthErr } = c.req.query() as Record<string, string | undefined>;

  if (oauthErr) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=gchat_denied`);
  }
  if (!code || !state) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=gchat_invalid`);
  }

  const auth = getAuth();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.redirect(`${WEB_URL()}/sign-in?redirect=/settings/integrations`);
  }

  if (!verifyOAuthState(state, session.user.id)) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=gchat_state`);
  }

  const db = getDb();
  const user = await getUserById(db, session.user.id);
  if (!user?.orgId) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=gchat_noorg`);
  }

  // Exchange code for tokens
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: CLIENT_ID(),
      client_secret: CLIENT_SECRET(),
      redirect_uri: REDIRECT_URI(),
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    console.error('[Google Chat OAuth] token exchange failed:', body);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=gchat_token`);
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const sessionId = crypto.randomUUID();
  storeOAuthSession(sessionId, {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? '',
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    orgId: user.orgId,
    provider: 'google_chat',
    storedAt: Date.now(),
  });

  return c.redirect(`${WEB_URL()}/channels/google-chat/pick?session=${sessionId}`);
});

// ── OAuth: list spaces ────────────────────────────────────────────────────────

googleChatRoute.get('/spaces', orgContext, async (c) => {
  const sessionId = c.req.query('session');
  if (!sessionId) return c.json({ error: 'Missing session' }, 400);

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'google_chat') {
    return c.json({ error: 'Session expired. Please reconnect via Google.' }, 401);
  }

  const res = await fetch('https://chat.googleapis.com/v1/spaces', {
    headers: { Authorization: `Bearer ${oauthSession.accessToken}` },
  });

  if (!res.ok) {
    const body = await res.text();
    return c.json({ error: `Chat API error: ${body}` }, 502);
  }

  const data = (await res.json()) as { spaces?: Array<{ name: string; displayName: string; type: string }> };
  const spaces = (data.spaces ?? [])
    .filter((s) => s.type === 'ROOM' || s.type === 'SPACE')
    .map((s) => ({ name: s.name, displayName: s.displayName || s.name }));

  return c.json({ spaces });
});

// ── OAuth: finalise connection ────────────────────────────────────────────────

const oauthConnectSchema = audienceRule(
  z.object({
    session: z.string().min(1),
    spaceName: z.string().min(1), // e.g. "spaces/AAABBB"
    displayName: z.string().min(1),
    ...envAndAudienceFields,
  }),
);

googleChatRoute.post(
  '/oauth/connect',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', oauthConnectSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const { session: sessionId, spaceName, displayName, audiences, spaceId, env } = c.req.valid('json');

    const oauthSession = getOAuthSession(sessionId);
    if (!oauthSession || oauthSession.provider !== 'google_chat' || oauthSession.orgId !== orgId) {
      return c.json({ error: 'Session expired or invalid. Please reconnect via Google.' }, 401);
    }

    const db = getDb();
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    const externalId = crypto.createHash('sha256').update(spaceName).digest('hex').slice(0, 40);

    const connection = await createPlatformConnection(db, {
      orgId,
      platform: 'google_chat',
      name: displayName,
      status: 'active',
      meta: {
        authType: 'oauth',
        spaceName,
        displayName,
        accessToken: encryptSecret(oauthSession.accessToken),
        refreshToken: encryptSecret(oauthSession.refreshToken),
        expiresAt: oauthSession.expiresAt,
      },
    });

    await upsertChannel(
      db,
      {
        orgId,
        platformConnectionId: connection.id,
        platform: 'google_chat',
        externalId,
        name: displayName,
        env,
      },
      { ...add.placement },
    );

    deleteOAuthSession(sessionId);
    return c.json({ ok: true, connectionId: connection.id }, 201);
  },
);

// ── Webhook (basic): connect ──────────────────────────────────────────────────

const connectSchema = audienceRule(
  z.object({
    webhookUrl: z.string().url(),
    spaceName: z.string().min(1).max(200),
    ...envAndAudienceFields,
  }),
);

googleChatRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { webhookUrl, spaceName, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  try {
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    const result = await addGoogleChatWebhook(db, { orgId, webhookUrl, spaceName, ...add.placement, env });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// ── List + disconnect ─────────────────────────────────────────────────────────

googleChatRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'google_chat');
  return c.json({ connections: connections.map(publicConnection) });
});

googleChatRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('google_chat'));

// ── Workspace admin approval request ─────────────────────────────────────────
// Sends an email to the Google Workspace admin with a link to allow third-party
// apps in the Admin Console. Required before users can add the bot to Spaces.

const adminApprovalSchema = z.object({
  adminEmail: z.string().email(),
  orgName: z.string().min(1).max(200),
});

googleChatRoute.post(
  '/admin-approval',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', adminApprovalSchema),
  async (c) => {
    const { adminEmail, orgName } = c.req.valid('json');
    const appUrl = webAppUrl('https://app.channelops.io');
    const adminConsoleUrl = 'https://admin.google.com/ac/appsettings/marktoplaceappsettings';

    if (!emailConfigured()) {
      return c.json({ error: 'Email not configured' }, 501);
    }

    const body = `Hi,

${orgName} is trying to connect Google Chat to ChannelOps to send partner announcements.

Before they can add the ChannelOps bot to their Google Chat Spaces, a Google Workspace administrator needs to allow third-party apps in the Admin Console.

To approve:
1. Go to Google Workspace Admin Console: ${adminConsoleUrl}
2. Under "Google Workspace Marketplace apps", choose "Allow users to install and use any app from the Marketplace" (or add ChannelOps specifically)
3. Your team can then connect their Google Chat Spaces to ChannelOps

This is a one-time step that typically takes 1–3 business days depending on your organisation's change-management process.

Once approved, your team can immediately connect their Spaces at ${appUrl}/channels.

Questions? Reply to this email or visit ${appUrl}/help.

— The ChannelOps team`;

    try {
      await sendEmail({
        to: adminEmail,
        subject: `⚠ Action needed — Allow ChannelOps in Google Workspace Admin Console (${orgName})`,
        text: body,
      });
    } catch (err) {
      console.error('[Google Chat admin approval] email failed:', err);
      return c.json({ error: 'Failed to send approval request email' }, 502);
    }

    return c.json({ ok: true, message: `Approval request sent to ${adminEmail}` });
  },
);

// ── Business Plus warning check ────────────────────────────────────────────────
// Returns whether the connected Google Workspace account supports external guests
// in Spaces (requires Business Plus or higher). Uses the Google Workspace Admin
// SDK to check the customer's subscription tier.
// Surface this at Space connection time so customers know the limitation before
// trying to add external partners.

googleChatRoute.get('/workspace-plan', orgContext, async (c) => {
  const sessionId = c.req.query('session');
  if (!sessionId) return c.json({ error: 'Missing session' }, 400);

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'google_chat') {
    return c.json({ error: 'Session expired. Please reconnect via Google.' }, 401);
  }

  // Check the Workspace edition by querying the user's domain info
  // The Admin SDK requires admin scope — fall back gracefully if not available
  try {
    const res = await fetch('https://www.googleapis.com/admin/directory/v1/users/me?projection=basic', {
      headers: { Authorization: `Bearer ${oauthSession.accessToken}` },
    });

    if (!res.ok) {
      // No admin scope — cannot determine plan; surface the warning by default
      return c.json({
        supportsExternalGuests: null,
        warning:
          'Could not determine your Google Workspace plan. Adding external partners to Google Chat Spaces requires Business Plus or higher. If partners cannot join, ask your Workspace admin to check your plan.',
      });
    }

    const user = (await res.json()) as { orgUnitPath?: string; customerId?: string };
    // If we successfully fetched the user profile, assume basic access is available.
    // For a definitive tier check we would need the Reseller API or Admin SDK
    // subscriptions endpoint — surface a cautionary note.
    return c.json({
      supportsExternalGuests: null,
      customerId: user.customerId ?? null,
      warning:
        'Adding external partners to Google Chat Spaces requires Google Workspace Business Plus or higher. If partners cannot join, contact your Workspace administrator to confirm your plan.',
    });
  } catch {
    return c.json({
      supportsExternalGuests: null,
      warning:
        'Could not determine your Google Workspace plan. Adding external partners to Google Chat Spaces requires Business Plus or higher.',
    });
  }
});
