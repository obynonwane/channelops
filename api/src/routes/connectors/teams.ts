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

import crypto from 'node:crypto';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import { addTeamsChannel } from '../../services/teams-connector.js';
import {
  getPlatformConnectionsByOrg,
  deletePlatformConnection,
  createPlatformConnection,
} from '../../repositories/platform-connections.js';
import { upsertChannel } from '../../repositories/channels.js';
import { encryptSecret } from '../../db/index.js';
import { generateOAuthState, verifyOAuthState } from '../../db/index.js';
import { storeOAuthSession, getOAuthSession, deleteOAuthSession } from '../../lib/oauth-temp-sessions.js';
import { users } from '../../db/index.js';
import { eq } from 'drizzle-orm';
import type { HonoEnv } from '../../hono-types.js';

export const teamsRoute = new Hono<HonoEnv>();

const APP_URL = () => process.env['APP_URL'] ?? 'http://localhost:3001';
const WEB_URL = () => process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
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

teamsRoute.get('/oauth/start', orgContext, async c => {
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
  return c.redirect(
    `https://login.microsoftonline.com/${TENANT_ID()}/oauth2/v2.0/authorize?${params}`
  );
});

// ── OAuth: callback ───────────────────────────────────────────────────────────

teamsRoute.get('/oauth/callback', async c => {
  const { code, state, error: oauthErr } = c.req.query() as Record<string, string | undefined>;

  if (oauthErr) {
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
  const user = await db.query.users.findFirst({ where: eq(users.id, session.user.id) });
  if (!user?.orgId) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_noorg`);
  }

  // Exchange code for tokens
  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${TENANT_ID()}/oauth2/v2.0/token`,
    {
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
    }
  );

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    console.error('[Teams OAuth] token exchange failed:', body);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=teams_token`);
  }

  const tokens = await tokenRes.json() as {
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

teamsRoute.get('/teams-list', orgContext, async c => {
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

  const { value } = await res.json() as { value: Array<{ id: string; displayName: string }> };
  return c.json({ teams: value.map(t => ({ id: t.id, name: t.displayName })) });
});

// ── OAuth: list channels for a team ──────────────────────────────────────────

teamsRoute.get('/channels-list', orgContext, async c => {
  const { session: sessionId, teamId } = c.req.query() as Record<string, string | undefined>;
  if (!sessionId || !teamId) return c.json({ error: 'Missing session or teamId' }, 400);

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'teams') {
    return c.json({ error: 'Session expired. Please reconnect via Microsoft.' }, 401);
  }

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/teams/${encodeURIComponent(teamId)}/channels`,
    { headers: { Authorization: `Bearer ${oauthSession.accessToken}` } }
  );

  if (!res.ok) {
    const body = await res.text();
    return c.json({ error: `Graph API error: ${body}` }, 502);
  }

  const { value } = await res.json() as { value: Array<{ id: string; displayName: string }> };
  return c.json({ channels: value.map(ch => ({ id: ch.id, name: ch.displayName })) });
});

// ── OAuth: finalise connection ────────────────────────────────────────────────

const oauthConnectSchema = z.object({
  session: z.string().min(1),
  teamId: z.string().min(1),
  teamName: z.string().min(1),
  channelId: z.string().min(1),
  channelName: z.string().min(1),
});

teamsRoute.post('/oauth/connect', orgContext, zValidator('json', oauthConnectSchema), async c => {
  const orgId = c.get('orgId');
  const { session: sessionId, teamId, teamName, channelId, channelName } = c.req.valid('json');

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'teams' || oauthSession.orgId !== orgId) {
    return c.json({ error: 'Session expired or invalid. Please reconnect via Microsoft.' }, 401);
  }

  const db = getDb();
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

  await upsertChannel(db, {
    orgId,
    platformConnectionId: connection.id,
    platform: 'teams',
    externalId,
    name: `${teamName} / ${channelName}`,
    env: 'live',
  });

  deleteOAuthSession(sessionId);
  return c.json({ ok: true, connectionId: connection.id }, 201);
});

// ── Webhook (basic): connect ──────────────────────────────────────────────────

const connectSchema = z.object({
  webhookUrl: z.string().url(),
  channelName: z.string().min(1).max(200),
});

teamsRoute.post('/connect', orgContext, zValidator('json', connectSchema), async c => {
  const orgId = c.get('orgId');
  const { webhookUrl, channelName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await addTeamsChannel(db, { orgId, webhookUrl, channelName });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// ── List + disconnect ─────────────────────────────────────────────────────────

teamsRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'teams');
  return c.json({ connections });
});

teamsRoute.delete('/connections/:id', orgContext, async c => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});
