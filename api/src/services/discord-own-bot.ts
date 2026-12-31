/** A customer's own Discord bot: check a pasted token, then connect one of the servers it is in. */

import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import {
  createPlatformConnection,
  getPlatformConnectionsByOrg,
  mergePlatformConnectionMeta,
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

async function readJson(path: string, token: string): Promise<unknown | null> {
  try {
    const res = await get(path, token);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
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
  const [guilds, app] = await Promise.all([readJson('/users/@me/guilds', token), readJson('/applications/@me', token)]);
  const servers = Array.isArray(guilds)
    ? (guilds as Array<Record<string, unknown>>).map((g) => ({
        id: String(g['id']),
        name: String(g['name'] ?? g['id']),
      }))
    : [];
  return {
    bot: { id: me.id, name: typeof me.username === 'string' ? me.username : 'Your bot' },
    servers,
    installUrl: installUrlFor(me.id),
    messageContentIntent: intentOn(app),
  };
}

async function existingBotConnection(db: Db, orgId: string, guildId: string): Promise<string | null> {
  const all = await getPlatformConnectionsByOrg(db, orgId, 'discord');
  const match = all.find((c) => {
    const meta = (c.meta ?? {}) as Record<string, unknown>;
    return meta['mode'] === 'bot' && meta['guildId'] === guildId;
  });
  return match?.id ?? null;
}

export async function connectOwnBot(
  db: Db,
  orgId: string,
  { token, guildId }: { token: string; guildId: string },
): Promise<{ connectionId: string }> {
  const checked = await checkOwnBot(token);
  const server = checked.servers.find((s) => s.id === guildId);
  if (!server) throw new OwnBotError('Your bot is not in that server yet. Add it, then check again.');

  const probe = await get(`/guilds/${guildId}/channels`, token);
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
  const existing = await existingBotConnection(db, orgId, guildId);
  if (existing) {
    await mergePlatformConnectionMeta(db, existing, orgId, identity);
    return { connectionId: existing };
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
