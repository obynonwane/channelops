/** A customer's own Discord bot: check a pasted token, then connect one of the servers it is in. */

import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import {
  createPlatformConnection,
  getPlatformConnectionsByOrg,
  mergePlatformConnectionMeta,
  setPlatformConnectionStatus,
} from '../repositories/platform-connections.js';
import { BOT_PERMISSIONS } from './discord-permissions.js';

const API = 'https://discord.com/api/v10';
const MESSAGE_CONTENT = (1 << 18) | (1 << 19);

/** The message is plain English for the person pasting the token; it never holds the token. */
export class OwnBotError extends Error {}

export interface OwnBotCheck {
  bot: { id: string; name: string };
  servers: Array<{ id: string; name: string }>;
  installUrl: string;
  messageContentIntent: boolean | null;
}

const get = (path: string, token: string) => fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token}` } });

const BUSY = 'Discord is busy right now. Wait a moment and try again.';

/** The answer of a Discord read: 401 means the token is wrong; a rate limit, a server error or no answer means try again. */
async function readJson(path: string, token: string): Promise<unknown | null> {
  let res: Response;
  try {
    res = await get(path, token);
  } catch {
    throw new OwnBotError(BUSY);
  }
  if (res.ok) return res.json();
  if (res.status === 429 || res.status >= 500) throw new OwnBotError(BUSY);
  return null;
}

async function readOptional(path: string, token: string): Promise<unknown | null> {
  try {
    return await readJson(path, token);
  } catch {
    return null;
  }
}

const GUILD_PAGE = 200;
const MAX_GUILD_PAGES = 5;

/** The servers the bot is in, page by page (Discord answers at most 200 at a time). */
async function readServers(token: string): Promise<Array<{ id: string; name: string }>> {
  const servers: Array<{ id: string; name: string }> = [];
  let after = '';
  for (let page = 0; page < MAX_GUILD_PAGES; page++) {
    const query = `?limit=${GUILD_PAGE}${after ? `&after=${after}` : ''}`;
    const batch = await readJson(`/users/@me/guilds${query}`, token);
    if (!Array.isArray(batch)) break;
    for (const g of batch as Array<Record<string, unknown>>) {
      servers.push({ id: String(g['id']), name: String(g['name'] ?? g['id']) });
    }
    if (batch.length < GUILD_PAGE) break;
    after = servers[servers.length - 1]!.id;
  }
  return servers;
}

function intentOn(app: unknown): boolean | null {
  const flags = (app as { flags?: unknown } | null)?.flags;
  return typeof flags === 'number' ? (flags & MESSAGE_CONTENT) !== 0 : null;
}

function installUrlFor(botId: string): string {
  const params = new URLSearchParams({
    client_id: botId,
    permissions: BOT_PERMISSIONS,
    scope: 'bot applications.commands',
  });
  return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

export async function checkOwnBot(token: string): Promise<OwnBotCheck> {
  const me = (await readJson('/users/@me', token)) as { id?: unknown; username?: unknown } | null;
  if (typeof me?.id !== 'string') {
    throw new OwnBotError('Discord did not accept that bot token. Copy it again from the Bot tab of your application.');
  }
  const [servers, app] = await Promise.all([readServers(token), readOptional('/applications/@me', token)]);
  return {
    bot: { id: me.id, name: typeof me.username === 'string' ? me.username : 'Your bot' },
    servers,
    installUrl: installUrlFor(me.id),
    messageContentIntent: intentOn(app),
  };
}

type Existing = { id: string; own: boolean } | null;

async function existingBotConnection(db: Db, orgId: string, guildId: string): Promise<Existing> {
  const all = await getPlatformConnectionsByOrg(db, orgId, 'discord');
  for (const c of all) {
    const meta = (c.meta ?? {}) as Record<string, unknown>;
    if (meta['mode'] === 'bot' && meta['guildId'] === guildId) return { id: c.id, own: meta['own'] === true };
  }
  return null;
}

export async function connectOwnBot(
  db: Db,
  orgId: string,
  { token, guildId }: { token: string; guildId: string },
): Promise<{ connectionId: string }> {
  const checked = await checkOwnBot(token);
  const server = checked.servers.find((s) => s.id === guildId);
  if (!server) throw new OwnBotError('Your bot is not in that server yet. Add it, then check again.');

  const existing = await existingBotConnection(db, orgId, guildId);
  if (existing && !existing.own) {
    throw new OwnBotError(
      'That server is already connected through the ChannelOps bot. Disconnect it first, then connect your own bot.',
    );
  }

  let probe: Response;
  try {
    probe = await get(`/guilds/${guildId}/channels`, token);
  } catch {
    throw new OwnBotError(BUSY);
  }
  if (probe.status === 403) {
    throw new OwnBotError('Your bot cannot see the channels of that server. Give it the View Channels permission.');
  }
  if (!probe.ok) throw new OwnBotError('Discord would not list the channels of that server. Try again in a moment.');

  const identity = {
    token: encryptSecret(token),
    own: true,
    botId: checked.bot.id,
    botName: checked.bot.name,
    guildName: server.name,
  };
  if (existing) {
    await mergePlatformConnectionMeta(db, existing.id, orgId, identity);
    await setPlatformConnectionStatus(db, existing.id, orgId, 'active');
    return { connectionId: existing.id };
  }
  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'discord',
    name: server.name,
    status: 'active',
    meta: {
      guildId,
      guildName: server.name,
      token: identity.token,
      mode: 'bot',
      own: true,
      botId: identity.botId,
      botName: identity.botName,
    },
  });
  return { connectionId: connection.id };
}
