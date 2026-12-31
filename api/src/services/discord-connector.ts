/**
 * Discord connector — OAuth bot install, webhook send-only, and channel discovery.
 * Actual message sending happens in the worker.
 */

import type { AddPlacement } from './audiences.js';
import type { ChannelEnv } from '../types/index.js';
import { safeFetch } from '../lib/safe-fetch.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import { audienceIdsFor, type AudienceChoice } from './audiences.js';
import type { Db } from '../db/index.js';
import { apiPublicUrl } from '../lib/public-url.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { placeConnectionChannelsInHomeSpace } from './channel-home.js';

const getClientId = () => process.env['DISCORD_CLIENT_ID'] ?? '';
const getClientSecret = () => process.env['DISCORD_CLIENT_SECRET'] ?? '';
const getBotToken = () => process.env['DISCORD_BOT_TOKEN'] ?? '';
const getRedirectUri = () => `${apiPublicUrl()}/api/connectors/discord/callback`;

// Bot permission integer:
//   Send Messages      (0x800)   = 2048
//   Read Message Hist  (0x10000) = 65536
//   Add Reactions      (0x40)    = 64
//   View Channel       (0x400)   = 1024
// Total = 2048 + 65536 + 64 + 1024 = 68672
const BOT_PERMISSIONS = '68672';

export function buildDiscordInstallUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: getClientId(),
    permissions: BOT_PERMISSIONS,
    scope: 'bot applications.commands',
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    state,
  });
  return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

const DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com']);

/** A Discord webhook address: https on one of Discord's own hosts, under /api/webhooks/. */
export function isDiscordWebhookUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && DISCORD_HOSTS.has(url.hostname) && url.pathname.startsWith('/api/webhooks/');
  } catch {
    return false;
  }
}

/**
 * Create a send-only connection using a Discord webhook URL.
 * No bot install required — operator pastes the webhook URL from Discord channel settings.
 * Limitation: no ack polling, no monitoring (webhook is write-only).
 */
export async function connectDiscordWebhook(
  db: Db,
  webhookUrl: string,
  orgId: string,
  placement: AddPlacement,
  env: ChannelEnv = 'live',
): Promise<{ connectionId: string; channelId: string }> {
  // Validate the webhook URL format and fetch its metadata. Only Discord's own webhook address is called.
  if (!isDiscordWebhookUrl(webhookUrl)) {
    throw new Error('Invalid webhook URL — it must be a Discord webhook address.');
  }
  const res = await safeFetch(webhookUrl);
  if (!res.ok) {
    throw new Error('Invalid webhook URL — could not reach Discord webhook endpoint.');
  }
  const data = (await res.json()) as Record<string, unknown>;
  const webhookId = String(data['id'] ?? '');
  const channelIdExternal = String(data['channel_id'] ?? '');
  const guildId = String(data['guild_id'] ?? '');
  const webhookName = String(data['name'] ?? 'Discord webhook');

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'discord',
    name: webhookName || 'Discord (send-only)',
    status: 'active',
    meta: {
      webhookId,
      // Encrypt the full webhook URL — it is sensitive; never log or display in cleartext
      webhookUrl: encryptSecret(webhookUrl),
      channelId: channelIdExternal,
      guildId,
      mode: 'webhook',
    },
  });

  const channel = await upsertChannel(
    db,
    {
      orgId,
      platformConnectionId: connection.id,
      platform: 'discord',
      externalId: channelIdExternal,
      name: `#${channelIdExternal} (send-only)`,
      env,
    },
    { ...placement },
  );

  await placeConnectionChannelsInHomeSpace(db, orgId, connection.id, [channel.id]);
  return { connectionId: connection.id, channelId: channel.id };
}

/**
 * Regenerate a Discord webhook by deleting the old one and creating a new one.
 * Requires the bot token (not available in webhook-only mode — that requires manual steps in Discord).
 */
export async function regenerateDiscordWebhook(encryptedWebhookUrl: string): Promise<{ newWebhookUrl: string }> {
  const webhookUrl = decryptSecret(encryptedWebhookUrl);

  // Extract webhook id and token from URL: .../webhooks/{id}/{token}
  const match = webhookUrl.match(/webhooks\/(\d+)\/([^/?]+)/);
  if (!match) throw new Error('Cannot parse webhook URL');
  const [, webhookId, webhookToken] = match;

  // Refresh by re-fetching via Discord webhook API — Discord does not have a public rotate endpoint.
  // Instead we delete and the caller must reconnect. Signal this.
  await fetch(`https://discord.com/api/v10/webhooks/${webhookId}/${webhookToken}`, {
    method: 'DELETE',
  });

  throw new Error(
    'Webhook deleted. Please create a new webhook in Discord channel settings and paste the new URL here.',
  );
}

async function discordApi(path: string, options?: RequestInit): Promise<unknown> {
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

async function fetchInstalledGuild(code: string): Promise<{ guildId: string; guildName: string }> {
  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getClientId(),
      client_secret: getClientSecret(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri(),
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    // Discord returns 400 with code 50035 when the bot hits the 100-server limit
    // and verification hasn't been obtained.
    if (body.includes('50035') || body.includes('Maximum number of guilds reached')) {
      throw new Error('SERVER_LIMIT');
    }
    throw new Error(`Discord OAuth error: ${tokenRes.status}`);
  }

  const tokenData = (await tokenRes.json()) as Record<string, unknown>;
  const guild = tokenData['guild'] as Record<string, unknown> | undefined;
  const guildId = String(guild?.['id'] ?? '');
  if (!guildId) throw new Error('NO_SERVER');
  return { guildId, guildName: String(guild?.['name'] ?? 'Discord Server') };
}

export async function exchangeDiscordCode(db: Db, code: string, orgId: string): Promise<{ connectionId: string }> {
  // The OAuth access token is a user-level Bearer token; Discord only accepts the application's own bot token as `Bot`.
  const botToken = getBotToken();
  if (!botToken) throw new Error('NOT_CONFIGURED');

  const { guildId, guildName } = await fetchInstalledGuild(code);

  // Detect permission issues: try to list channels to verify "Manage Server" scope
  const channelTestRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (channelTestRes.status === 403) {
    throw new Error('MISSING_PERMISSIONS');
  }
  if (!channelTestRes.ok) throw new Error('BOT_TOKEN_REJECTED');

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'discord',
    name: guildName,
    status: 'active',
    meta: {
      guildId,
      guildName,
      token: encryptSecret(botToken),
      mode: 'bot',
    },
  });

  return { connectionId: connection.id };
}

const GUILD_TEXT = 0;
const GUILD_ANNOUNCEMENT = 5;
const POSTABLE_CHANNEL_TYPES: ReadonlySet<unknown> = new Set([GUILD_TEXT, GUILD_ANNOUNCEMENT]);

/** Fetch text and announcement channels from a Discord guild and upsert into our DB. */
export async function syncDiscordChannels(
  db: Db,
  connectionId: string,
  orgId: string,
  { guildId, botToken, audience }: { guildId: string; botToken: string; audience: AudienceChoice },
): Promise<{ imported: number }> {
  const chList = (await discordApi(`/guilds/${guildId}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  })) as Array<Record<string, unknown>>;

  const textChannels = chList.filter((ch) => POSTABLE_CHANNEL_TYPES.has(ch['type']));
  let imported = 0;
  const importedIds: string[] = [];

  for (const ch of textChannels) {
    const id = String(ch['id']);
    const name = String(ch['name'] ?? id);
    const row = await upsertChannel(
      db,
      {
        orgId,
        platformConnectionId: connectionId,
        platform: 'discord',
        externalId: id,
        name,
        env: audience.env ?? 'live',
      },
      {
        audienceIds: audienceIdsFor(audience, id),
        spaceId: audience.spaceId,
        assignedBy: audience.assignedBy,
        keepEnv: true,
      },
    );
    importedIds.push(row.id);
    imported++;
  }

  await placeConnectionChannelsInHomeSpace(db, orgId, connectionId, importedIds);
  return { imported };
}
