/**
 * Discord connector — OAuth bot install and channel discovery.
 * Actual message sending happens in the worker.
 */

import { encryptSecret } from '../db/index.js';
import {
  createPlatformConnection,
} from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const DISCORD_CLIENT_ID = process.env['DISCORD_CLIENT_ID']!;
const DISCORD_CLIENT_SECRET = process.env['DISCORD_CLIENT_SECRET']!;
const DISCORD_REDIRECT_URI = `${process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001'}/api/connectors/discord/callback`;

// Bot permission integer: Send Messages (0x800) + Read Message History (0x10000)
const BOT_PERMISSIONS = '68608';

export function buildDiscordInstallUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    permissions: BOT_PERMISSIONS,
    scope: 'bot applications.commands',
    redirect_uri: DISCORD_REDIRECT_URI,
    response_type: 'code',
    state,
  });
  return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

async function discordApi(
  path: string,
  options?: RequestInit
): Promise<unknown> {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Discord API error ${res.status}: ${text}`);
  }
  return res.json();
}

export async function exchangeDiscordCode(
  db: Db,
  code: string,
  orgId: string
): Promise<{ connectionId: string }> {
  // Exchange code for token.
  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      client_secret: DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: DISCORD_REDIRECT_URI,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Discord OAuth error: ${tokenRes.status}`);
  }

  const tokenData = (await tokenRes.json()) as Record<string, unknown>;
  const botToken = String(tokenData['access_token'] ?? '');

  // Fetch guild info via the bot token.
  const guild = tokenData['guild'] as Record<string, unknown> | undefined;
  const guildId = String(guild?.['id'] ?? '');
  const guildName = String(guild?.['name'] ?? 'Discord Server');

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'discord',
    name: guildName,
    status: 'active',
    meta: {
      guildId,
      guildName,
      token: encryptSecret(botToken),
    },
  });

  return { connectionId: connection.id };
}

/** Fetch text channels from a Discord guild and upsert into our DB. */
export async function syncDiscordChannels(
  db: Db,
  connectionId: string,
  orgId: string,
  guildId: string,
  botToken: string
): Promise<{ imported: number }> {
  const chList = (await discordApi(`/guilds/${guildId}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  })) as Array<Record<string, unknown>>;

  // Type 0 = GUILD_TEXT
  const textChannels = chList.filter(ch => ch['type'] === 0);
  let imported = 0;

  for (const ch of textChannels) {
    const id = String(ch['id']);
    const name = String(ch['name'] ?? id);
    await upsertChannel(db, {
      orgId,
      platformConnectionId: connectionId,
      platform: 'discord',
      externalId: id,
      name,
      env: 'live',
    });
    imported++;
  }

  return { imported };
}
