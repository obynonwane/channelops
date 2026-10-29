import { Hono } from 'hono';
import { generateOAuthState, verifyOAuthState } from '../../db/index.js';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import {
  buildDiscordInstallUrl,
  exchangeDiscordCode,
  syncDiscordChannels,
} from '../../services/discord-connector.js';
import {
  getPlatformConnectionsByOrg,
  getPlatformConnection,
} from '../../repositories/platform-connections.js';
import { decryptSecret } from '../../db/index.js';
import type { HonoEnv } from '../../hono-types.js';

export const discordRoute = new Hono<HonoEnv>();

const WEB_URL = () => process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';

discordRoute.get('/install', orgContext, async c => {
  if (!process.env['DISCORD_CLIENT_ID'] || !process.env['DISCORD_CLIENT_SECRET']) {
    return c.json({ error: 'Discord OAuth not configured. Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.' }, 503);
  }
  const userId = c.get('userId');
  const state = generateOAuthState(userId);
  return c.redirect(buildDiscordInstallUrl(state));
});

discordRoute.get('/callback', async c => {
  const { code, state, error } = c.req.query() as Record<string, string | undefined>;

  if (error) return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_denied`);
  if (!code || !state) return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_invalid`);

  const auth = getAuth();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.redirect(`${WEB_URL()}/sign-in?redirect=/settings/integrations`);

  if (!verifyOAuthState(state, session.user.id)) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_state`);
  }

  const db = getDb();
  const { users } = await import('../../db/index.js');
  const { eq } = await import('drizzle-orm');
  const user = await db.query.users.findFirst({
    where: eq(users.id, session.user.id),
  });
  if (!user) return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_nouser`);

  try {
    const { connectionId } = await exchangeDiscordCode(db, code, user.orgId);
    return c.redirect(`${WEB_URL()}/settings/integrations?connected=discord&id=${connectionId}`);
  } catch (err) {
    console.error('[Discord OAuth] code exchange failed:', err);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_token`);
  }
});

discordRoute.get('/connections', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'discord');
  return c.json({ connections });
});

discordRoute.post('/connections/:id/sync', orgContext, async c => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  if (!meta?.['token'] || !meta?.['guildId']) {
    return c.json({ error: 'Missing token or guildId on connection' }, 400);
  }

  const botToken = decryptSecret(meta['token']);
  const result = await syncDiscordChannels(
    db,
    connectionId,
    orgId,
    meta['guildId'],
    botToken
  );
  return c.json(result);
});
