import { callerOf } from '../../lib/space-access.js';
import { Hono, type Context } from 'hono';
import {
  audienceRule,
  envAndAudienceFields,
  resolveAudienceChoice,
  resolveAddRequest,
} from '../../services/audiences.js';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import {
  buildDiscordInstallUrl,
  exchangeDiscordCode,
  syncDiscordChannels,
  listDiscordChannels,
  connectDiscordWebhook,
} from '../../services/discord-connector.js';
import { gatewayStates } from '../../services/discord-gateway-state.js';
import { getPlatformConnectionsByOrg, getPlatformConnection } from '../../repositories/platform-connections.js';
import { getUserById } from '../../repositories/users.js';
import type { HonoEnv } from '../../hono-types.js';
import { webAppUrl } from '../../lib/web-url.js';
import { decryptSecret } from '../../lib/secrets.js';
import { generateOAuthState, verifyOAuthState } from '../../lib/oauth-state.js';
import { publicConnection } from '../../lib/public-connection.js';
import { requireConnectorAdmin, requireSender } from '../../middleware/space-access.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { checkOwnBot, connectOwnBot, OwnBotError } from '../../services/discord-own-bot.js';
import { disconnectHandler } from './disconnect.js';
import { isOrgAdmin } from '../../lib/space-access.js';
import { installQuery, refuseSpaceTheCallerCannotManage, saveHomeSpace } from './home-space.js';

export const discordRoute = new Hono<HonoEnv>();

const WEB_URL = () => webAppUrl('http://localhost:3000');

discordRoute.get('/install', orgContext, requireConnectorAdmin, zValidator('query', installQuery), async (c) => {
  if (!process.env['DISCORD_CLIENT_ID'] || !process.env['DISCORD_CLIENT_SECRET'] || !process.env['DISCORD_BOT_TOKEN']) {
    return c.json(
      {
        error:
          'Discord is not set up on this server. Set DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and DISCORD_BOT_TOKEN.',
      },
      503,
    );
  }
  const userId = c.get('userId');
  const { spaceId } = c.req.valid('query');
  const refused = await refuseSpaceTheCallerCannotManage(
    { userId, orgId: c.get('orgId'), orgRole: c.get('orgRole') },
    spaceId,
  );
  if (refused) return c.json({ error: refused.error }, refused.status);
  const state = generateOAuthState(userId, spaceId);
  return c.redirect(buildDiscordInstallUrl(state));
});

const ownBotToken = z.string().min(20).max(200);

/** An own-bot problem the person can fix is a 400 with its plain sentence; anything else is left to the error handler. */
async function ownBotAnswer(c: Context<HonoEnv>, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof OwnBotError) return c.json({ error: err.message }, 400);
    throw err;
  }
}

discordRoute.post(
  '/own-bot/check',
  orgContext,
  requireConnectorAdmin,
  rateLimit(20),
  zValidator('json', z.object({ token: ownBotToken })),
  (c) => ownBotAnswer(c, async () => c.json(await checkOwnBot(c.req.valid('json').token))),
);

async function connectOwnBotFor(
  c: Context<HonoEnv>,
  { token, guildId, spaceId }: { token: string; guildId: string; spaceId?: string | undefined },
): Promise<Response> {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const refused = await refuseSpaceTheCallerCannotManage({ userId, orgId, orgRole: c.get('orgRole') }, spaceId);
  if (refused) return c.json({ error: refused.error }, refused.status);
  const db = getDb();
  const { connectionId } = await connectOwnBot(db, orgId, { token, guildId });
  if (spaceId) await saveHomeSpace(db, orgId, connectionId, generateOAuthState(userId, spaceId));
  return c.json({ connectionId });
}

discordRoute.post(
  '/own-bot/connect',
  orgContext,
  requireConnectorAdmin,
  zValidator(
    'json',
    z.object({ token: ownBotToken, guildId: z.string().min(1), spaceId: z.string().uuid().optional() }),
  ),
  (c) => ownBotAnswer(c, () => connectOwnBotFor(c, c.req.valid('json'))),
);

discordRoute.get('/callback', async (c) => {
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
  const user = await getUserById(db, session.user.id);
  if (!user) return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_nouser`);
  if (!isOrgAdmin(user.orgRole)) return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_forbidden`);

  try {
    const { connectionId } = await exchangeDiscordCode(db, code, user.orgId);
    await saveHomeSpace(db, user.orgId, connectionId, state);
    return c.redirect(`${WEB_URL()}/settings/integrations?connected=discord&id=${connectionId}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'SERVER_LIMIT') {
      return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_server_limit`);
    }
    if (msg === 'MISSING_PERMISSIONS') {
      return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_missing_permissions`);
    }
    console.error('[Discord OAuth] code exchange failed:', err);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=discord_token`);
  }
});

discordRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'discord');
  const gateway = await gatewayStates(connections.filter((conn) => conn.status === 'active').map((conn) => conn.id));
  return c.json({
    connections: connections.map((conn) => ({ ...publicConnection(conn), gateway: gateway.get(conn.id) })),
  });
});

const botMeta = z.object({
  token: z.string().min(1),
  guildId: z.string().min(1),
  leftOut: z.array(z.string()).optional(),
});

const SENDER_ONLY = 'Only people who can send announcements can do this.';

discordRoute.get('/connections/:id/channels', orgContext, requireSender(SENDER_ONLY), async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);
  const meta = botMeta.safeParse(connection.meta);
  if (!meta.success) return c.json({ error: 'Missing token or guildId on connection' }, 400);

  const channels = await listDiscordChannels(db, {
    orgId,
    connectionId,
    guildId: meta.data.guildId,
    botToken: decryptSecret(meta.data.token),
    leftOut: meta.data.leftOut ?? [],
  });
  return c.json({ channels });
});

discordRoute.post(
  '/connections/:id/sync',
  orgContext,
  requireSender(SENDER_ONLY),
  zValidator(
    'json',
    audienceRule(z.object({ channelIds: z.array(z.string().min(1)).optional(), ...envAndAudienceFields })),
  ),
  async (c) => {
    const orgId = c.get('orgId');
    const connectionId = c.req.param('id');
    const db = getDb();

    const connection = await getPlatformConnection(db, connectionId, orgId);
    if (!connection) return c.json({ error: 'Connection not found' }, 404);

    const meta = botMeta.safeParse(connection.meta);
    if (!meta.success) return c.json({ error: 'Missing token or guildId on connection' }, 400);

    const { channelIds, ...picked } = c.req.valid('json');
    const chosen = await resolveAudienceChoice(db, callerOf(c), picked);
    if (!chosen.ok) return c.json({ error: chosen.error }, chosen.status);
    const result = await syncDiscordChannels(db, connectionId, orgId, {
      guildId: meta.data.guildId,
      botToken: decryptSecret(meta.data.token),
      audience: chosen.choice,
      channelIds,
      leftOut: meta.data.leftOut,
    });
    return c.json(result);
  },
);

// Send-only webhook connect — paste Discord webhook URL, no bot install required
discordRoute.post(
  '/webhook-connect',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', audienceRule(z.object({ webhookUrl: z.string().url(), ...envAndAudienceFields }))),
  async (c) => {
    const orgId = c.get('orgId');
    const { webhookUrl, audiences, spaceId, env } = c.req.valid('json');

    if (!webhookUrl.startsWith('https://discord.com/api/webhooks/')) {
      return c.json({ error: 'Invalid Discord webhook URL format' }, 400);
    }

    const db = getDb();
    try {
      const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
      if (!add.ok) return c.json({ error: add.error }, add.status);
      const result = await connectDiscordWebhook(db, webhookUrl, orgId, add.placement, env);
      return c.json({ ...result, mode: 'webhook', limitation: 'send-only — ack and monitoring not available' });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Failed to connect webhook' }, 400);
    }
  },
);

// Get masked webhook URL for a send-only connection (last 5 chars visible)
discordRoute.get('/connections/:id/webhook', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  if (!meta?.['webhookUrl']) {
    return c.json({ error: 'Not a webhook-mode connection' }, 400);
  }

  const fullUrl = decryptSecret(meta['webhookUrl']);
  // Show only last 5 chars; mask everything between the prefix and the end
  const suffix = fullUrl.slice(-5);
  const masked = `discord-webhook/••••••••••••••••••••${suffix}`;

  return c.json({ masked });
});

// Show full webhook URL — requires re-authentication (basic check: must be org owner/admin)
discordRoute.post('/connections/:id/webhook/reveal', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const orgRole = c.get('orgRole');
  const connectionId = c.req.param('id');

  // Only org owners and admins can reveal the full webhook URL
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can reveal webhook URLs' }, 403);
  }

  const db = getDb();
  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  if (!meta?.['webhookUrl']) {
    return c.json({ error: 'Not a webhook-mode connection' }, 400);
  }

  const fullUrl = decryptSecret(meta['webhookUrl']);
  return c.json({ webhookUrl: fullUrl });
});

discordRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('discord'));
