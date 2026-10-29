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

import crypto from 'node:crypto';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import { addGoogleChatWebhook } from '../../services/google-chat-connector.js';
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

export const googleChatRoute = new Hono<HonoEnv>();

const APP_URL = () => process.env['APP_URL'] ?? 'http://localhost:3001';
const WEB_URL = () => process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
const CLIENT_ID = () => process.env['GOOGLE_CHAT_CLIENT_ID'] ?? '';
const CLIENT_SECRET = () => process.env['GOOGLE_CHAT_CLIENT_SECRET'] ?? '';
const REDIRECT_URI = () => `${APP_URL()}/api/connectors/google-chat/oauth/callback`;

const SCOPES = [
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages.create',
].join(' ');

// ── OAuth: start ─────────────────────────────────────────────────────────────

googleChatRoute.get('/oauth/start', orgContext, async c => {
  if (!CLIENT_ID()) {
    return c.json({ error: 'Google Chat OAuth not configured. Set GOOGLE_CHAT_CLIENT_ID and GOOGLE_CHAT_CLIENT_SECRET.' }, 501);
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

googleChatRoute.get('/oauth/callback', async c => {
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
  const user = await db.query.users.findFirst({ where: eq(users.id, session.user.id) });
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

  const tokens = await tokenRes.json() as {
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

googleChatRoute.get('/spaces', orgContext, async c => {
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

  const data = await res.json() as { spaces?: Array<{ name: string; displayName: string; type: string }> };
  const spaces = (data.spaces ?? [])
    .filter(s => s.type === 'ROOM' || s.type === 'SPACE')
    .map(s => ({ name: s.name, displayName: s.displayName || s.name }));

  return c.json({ spaces });
});

// ── OAuth: finalise connection ────────────────────────────────────────────────

const oauthConnectSchema = z.object({
  session: z.string().min(1),
  spaceName: z.string().min(1),    // e.g. "spaces/AAABBB"
  displayName: z.string().min(1),
});

googleChatRoute.post('/oauth/connect', orgContext, zValidator('json', oauthConnectSchema), async c => {
  const orgId = c.get('orgId');
  const { session: sessionId, spaceName, displayName } = c.req.valid('json');

  const oauthSession = getOAuthSession(sessionId);
  if (!oauthSession || oauthSession.provider !== 'google_chat' || oauthSession.orgId !== orgId) {
    return c.json({ error: 'Session expired or invalid. Please reconnect via Google.' }, 401);
  }

  const db = getDb();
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

  await upsertChannel(db, {
    orgId,
    platformConnectionId: connection.id,
    platform: 'google_chat',
    externalId,
    name: displayName,
    env: 'live',
  });

  deleteOAuthSession(sessionId);
  return c.json({ ok: true, connectionId: connection.id }, 201);
});

// ── Webhook (basic): connect ──────────────────────────────────────────────────

const connectSchema = z.object({
  webhookUrl: z.string().url(),
  spaceName: z.string().min(1).max(200),
});

googleChatRoute.post('/connect', orgContext, zValidator('json', connectSchema), async c => {
  const orgId = c.get('orgId');
  const { webhookUrl, spaceName } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await addGoogleChatWebhook(db, { orgId, webhookUrl, spaceName });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// ── List + disconnect ─────────────────────────────────────────────────────────

googleChatRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'google_chat');
  return c.json({ connections });
});

googleChatRoute.delete('/connections/:id', orgContext, async c => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();
  const deleted = await deletePlatformConnection(db, id, orgId);
  if (!deleted) return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true });
});
