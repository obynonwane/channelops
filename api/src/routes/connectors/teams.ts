/**
 * Microsoft Teams connector.
 *
 * Two connect modes:
 *   1. OAuth (recommended) — Azure AD OAuth → Graph API team/channel picker
 *      Env vars: TEAMS_CLIENT_ID, TEAMS_CLIENT_SECRET, TEAMS_TENANT_ID (default 'common')
 *   2. Webhook (basic) — paste an Incoming Webhook URL from Teams channel settings
 *
 * OAuth sends messages via Graph API:
 *   POST https://graph.microsoft.com/v1.0/teams/{teamId}/channels/{channelId}/messages
 *
 * Webhook sends messages via the connector URL (MessageCard format).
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
import { addTeamsChannel } from '../../services/teams-connector.js';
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

export const teamsRoute = new Hono<HonoEnv>();

const APP_URL = () => process.env['APP_URL'] ?? 'http://localhost:3001';
const WEB_URL = () => webAppUrl('http://localhost:3000');
const CLIENT_ID = () => process.env['TEAMS_CLIENT_ID'] ?? '';
const CLIENT_SECRET = () => process.env['TEAMS_CLIENT_SECRET'] ?? '';
const TENANT_ID = () => process.env['TEAMS_TENANT_ID'] ?? 'common';
const REDIRECT_URI = () => `${APP_URL()}/api/connectors/teams/oauth/callback`;

const SCOPES = [
  'https://graph.microsoft.com/Channel.ReadBasic.All',
  'https://graph.microsoft.com/Team.ReadBasic.All',
  'https://graph.microsoft.com/ChannelMessage.Send',
  'offline_access',
].join(' ');

// ── OAuth: start ─────────────────────────────────────────────────────────────

teamsRoute.get('/oauth/start', orgContext, requireConnectorAdmin, async (c) => {
  if (!CLIENT_ID()) {
    return c.json({ error: 'Teams OAuth not configured. Set TEAMS_CLIENT_ID and TEAMS_CLIENT_SECRET.' }, 501);
  }
  const userId = c.get('userId');
  const state = generateOAuthState(userId);
  const params = new URLSearchParams({
    client_id: CLIENT_ID(),
    response_type: 'code',
    redirect_uri: REDIRECT_URI(),
    scope: SCOPES,
    state,
    prompt: 'select_account',
  });
  return c.redirect(`https://login.microsoftonline.com/${TENANT_ID()}/oauth2/v2.0/authorize?${params}`);
});

// ── Admin consent URL ─────────────────────────────────────────────────────────

teamsRoute.get('/admin-consent-url', orgContext, requireConnectorAdmin, async (c) => {
  if (!CLIENT_ID()) {
    return c.json({ error: 'Teams OAuth not configured.' }, 501);
  }
  const params = new URLSearchParams({
    client_id: CLIENT_ID(),
    redirect_uri: REDIRECT_URI(),
    scope: SCOPES,
  });
  const url = `https://login.microsoftonline.com/${TENANT_ID()}/adminconsent?${params}`;
  return c.json({ url });
});

// ── OAuth: callback ───────────────────────────────────────────────────────────

teamsRoute.get('/oauth/callback', async (c) => {
  const { code, state, error: oauthErr, admin_consent } = c.req.query() as Record<string, string | undefined>;

  // IT admin completed admin consent — redirect back with success notice
  if (admin_consent === 'True' && !code) {
    return c.redirect(`${WEB_URL()}/settings/integrations?teams_admin_consent=done`);
  }

  if (oauthErr) {
    // Azure AD requires admin consent before users can authorize
    if (oauthErr === 'access_denied' || oauthErr === 'admin_consent_required') {
      return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_admin_required`);
    }
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_denied`);
  }
  if (!code || !state) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_invalid`);
  }

  const auth = getAuth();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.redirect(`${WEB_URL()}/sign-in?redirect=/settings/integrations`);
  }

  if (!verifyOAuthState(state, session.user.id)) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_state`);
  }

  const db = getDb();
  const user = await getUserById(db, session.user.id);
  if (!user?.orgId) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_noorg`);
  }

  // Exchange code for tokens
  const tokenRes = await fetch(`https://login.microsoftonline.com/${TENANT_ID()}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI(),
      client_id: CLIENT_ID(),
      client_secret: CLIENT_SECRET(),
      scope: SCOPES,
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    console.error('[Teams OAuth] token exchange failed:', body);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_token`);
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const sessionId = crypto.randomUUID();
  storeOAuthSession(sessionId, {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    orgId: user.orgId,
    provider: 'teams',
    storedAt: Date.now(),
  });

  return c.redirect(`${WEB_URL()}/channels/teams/pick?session=${sessionId}`);
});

// ── OAuth: list joined teams ──────────────────────────────────────────────────

teamsRoute.get('/teams-list', orgContext, async (c) => {
  const sessionId = c.req.query('session');
  if (!sessionId) return c.json({ error: 'Missing session' }, 400);

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'teams') {
    return c.json({ error: 'Session expired. Please reconnect via Microsoft.' }, 401);
  }

  const res = await fetch('https://graph.microsoft.com/v1.0/me/joinedTeams', {
    headers: { Authorization: `Bearer ${oauthSession.accessToken}` },
  });

  if (!res.ok) {
    const body = await res.text();
    return c.json({ error: `Graph API error: ${body}` }, 502);
  }

  const { value } = (await res.json()) as { value: Array<{ id: string; displayName: string }> };
  return c.json({ teams: value.map((t) => ({ id: t.id, name: t.displayName })) });
});

// ── OAuth: list channels for a team ──────────────────────────────────────────

teamsRoute.get('/channels-list', orgContext, async (c) => {
  const { session: sessionId, teamId } = c.req.query() as Record<string, string | undefined>;
  if (!sessionId || !teamId) return c.json({ error: 'Missing session or teamId' }, 400);

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'teams') {
    return c.json({ error: 'Session expired. Please reconnect via Microsoft.' }, 401);
  }

  const res = await fetch(`https://graph.microsoft.com/v1.0/teams/${encodeURIComponent(teamId)}/channels`, {
    headers: { Authorization: `Bearer ${oauthSession.accessToken}` },
  });

  if (!res.ok) {
    const body = await res.text();
    return c.json({ error: `Graph API error: ${body}` }, 502);
  }

  const { value } = (await res.json()) as { value: Array<{ id: string; displayName: string }> };
  return c.json({ channels: value.map((ch) => ({ id: ch.id, name: ch.displayName })) });
});

// ── OAuth: finalise connection ────────────────────────────────────────────────

const oauthConnectSchema = audienceRule(
  z.object({
    session: z.string().min(1),
    teamId: z.string().min(1),
    teamName: z.string().min(1),
    channelId: z.string().min(1),
    channelName: z.string().min(1),
    ...envAndAudienceFields,
  }),
);

teamsRoute.post(
  '/oauth/connect',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', oauthConnectSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const {
      session: sessionId,
      teamId,
      teamName,
      channelId,
      channelName,
      audiences,
      spaceId,
      env,
    } = c.req.valid('json');

    const oauthSession = getOAuthSession(sessionId);
    if (!oauthSession || oauthSession.provider !== 'teams' || oauthSession.orgId !== orgId) {
      return c.json({ error: 'Session expired or invalid. Please reconnect via Microsoft.' }, 401);
    }

    const db = getDb();
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    const externalId = `${teamId}:${channelId}`;

    const connection = await createPlatformConnection(db, {
      orgId,
      platform: 'teams',
      name: `${teamName} / ${channelName}`,
      status: 'active',
      meta: {
        authType: 'oauth',
        teamId,
        teamName,
        channelId,
        channelName,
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
        platform: 'teams',
        externalId,
        name: `${teamName} / ${channelName}`,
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
    channelName: z.string().min(1).max(200),
    ...envAndAudienceFields,
  }),
);

teamsRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { webhookUrl, channelName, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  try {
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    const result = await addTeamsChannel(db, { orgId, webhookUrl, channelName, ...add.placement, env });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// ── List + disconnect ─────────────────────────────────────────────────────────

teamsRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'teams');
  return c.json({ connections: connections.map(publicConnection) });
});

teamsRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('teams'));

// ── IT admin approval request ─────────────────────────────────────────────────
// Sends an email to the IT admin with a link to approve the Teams app in the
// Teams Admin Center. Used when a customer's org-level approval is required.

const adminApprovalSchema = z.object({
  adminEmail: z.string().email(),
  orgName: z.string().min(1).max(200),
});

teamsRoute.post(
  '/admin-approval',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', adminApprovalSchema),
  async (c) => {
    const { adminEmail, orgName } = c.req.valid('json');
    const appUrl = webAppUrl('https://app.channelops.io');
    const teamsAdminUrl = 'https://admin.teams.microsoft.com/policies/app-permission';

    if (!emailConfigured()) {
      return c.json({ error: 'Email not configured' }, 501);
    }

    const body = `Hi,

${orgName} is trying to connect Microsoft Teams to ChannelOps to send partner announcements.

Before they can do this, a Teams administrator needs to allow the ChannelOps app in your organisation's Teams Admin Center.

This is a one-time step that typically takes:
  • Small companies (< 100 people): same day
  • Mid-size (100–1,000): 1–5 business days
  • Enterprise (1,000+): 1–4 weeks (security review)

To approve:
1. Go to the Teams Admin Center: ${teamsAdminUrl}
2. Find "ChannelOps" in the list of third-party apps
3. Set it to "Allowed" for your organisation

Once approved, your team can immediately connect their Teams channels.

Questions? Reply to this email or visit ${appUrl}/help.

— The ChannelOps team`;

    try {
      await sendEmail({
        to: adminEmail,
        subject: `⚠ Action needed — Approve ChannelOps in Teams Admin Center (${orgName})`,
        text: body,
      });
    } catch (err) {
      console.error('[Teams admin approval] email failed:', err);
      return c.json({ error: 'Failed to send approval request email' }, 502);
    }

    return c.json({ ok: true, message: `Approval request sent to ${adminEmail}` });
  },
);
