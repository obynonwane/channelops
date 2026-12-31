/**
 * Discord connector — OAuth bot install, webhook send-only, and channel discovery.
 * Actual message sending happens in the worker.
 */

import type { AddPlacement } from './audiences.js';
import type { ChannelEnv } from '../types/index.js';
import { safeFetch } from '../lib/safe-fetch.js';
import { createPlatformConnection, mergePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { findAddedExternalIds } from '../repositories/connection-channels.js';
import { upsertChannel } from '../repositories/channels.js';
import { audienceIdsFor, type AudienceChoice } from './audiences.js';
import type { Db } from '../db/index.js';
import { apiPublicUrl } from '../lib/public-url.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { placeConnectionChannelsInHomeSpace } from './channel-home.js';
import { botCanPost, parseOverwrites, parseRolePermissions, type BotAccess, type Overwrite } from './discord-access.js';

const getClientId = () => process.env['DISCORD_CLIENT_ID'] ?? '';
const getClientSecret = () => process.env['DISCORD_CLIENT_SECRET'] ?? '';
const getBotToken = () => process.env['DISCORD_BOT_TOKEN'] ?? '';
const getRedirectUri = () => `${apiPublicUrl()}/api/connectors/discord/callback`;

// Bot permission integer: View Channel (1<<10), Send Messages (1<<11), Add Reactions (1<<6), Read Message History
// (1<<16), Create Public Threads (1<<35, forum and media posts), Send Messages in Threads (1<<38).
const BOT_PERMISSIONS = String((1n << 10n) | (1n << 11n) | (1n << 6n) | (1n << 16n) | (1n << 35n) | (1n << 38n));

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

const CHANNEL_KINDS = {
  0: 'text',
  2: 'voice',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
  16: 'media',
} as const;

export type DiscordChannelKind = (typeof CHANNEL_KINDS)[keyof typeof CHANNEL_KINDS];

export interface DiscordChannelOption {
  id: string;
  name: string;
  kind: DiscordChannelKind;
}

export interface DiscordChannelListing extends DiscordChannelOption {
  connected: boolean;
  leftOut: boolean;
  /** False when Discord's permissions keep the bot from posting here; true when it can, or when that is unknown. */
  botCanPost: boolean;
}

interface GuildAccess {
  guildId: string;
  botToken: string;
}

async function fetchImportableChannels({
  guildId,
  botToken,
}: GuildAccess): Promise<Array<DiscordChannelOption & { overwrites: Overwrite[] }>> {
  const chList = (await discordApi(`/guilds/${guildId}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  })) as Array<Record<string, unknown>>;
  const out: Array<DiscordChannelOption & { overwrites: Overwrite[] }> = [];
  for (const ch of chList) {
    const kind = CHANNEL_KINDS[ch['type'] as keyof typeof CHANNEL_KINDS];
    if (!kind) continue;
    const id = String(ch['id']);
    out.push({ id, name: String(ch['name'] ?? id), kind, overwrites: parseOverwrites(ch['permission_overwrites']) });
  }
  return out;
}

async function fetchBotAccess({ guildId, botToken }: GuildAccess): Promise<BotAccess | null> {
  const headers = { Authorization: `Bot ${botToken}` };
  try {
    const [me, roles] = await Promise.all([
      discordApi('/users/@me', { headers }) as Promise<Record<string, unknown>>,
      discordApi(`/guilds/${guildId}/roles`, { headers }),
    ]);
    const botId = typeof me['id'] === 'string' ? me['id'] : '';
    const rolePermissions = parseRolePermissions(roles);
    if (!botId || !rolePermissions) return null;
    const member = (await discordApi(`/guilds/${guildId}/members/${botId}`, { headers })) as Record<string, unknown>;
    if (!Array.isArray(member['roles'])) return null;
    return { guildId, botId, botRoleIds: new Set(member['roles'].map(String)), rolePermissions };
  } catch (err) {
    console.warn('[discord] could not read the bot permissions, so no channel is marked', err);
    return null;
  }
}

/** Every channel of the server that can take a post, with whether it is already connected or was left out. */
export async function listDiscordChannels(
  db: Db,
  opts: GuildAccess & { orgId: string; connectionId: string; leftOut: string[] },
): Promise<DiscordChannelListing[]> {
  const [channels, access] = await Promise.all([fetchImportableChannels(opts), fetchBotAccess(opts)]);
  const connected = new Set(
    await findAddedExternalIds(
      db,
      opts.orgId,
      opts.connectionId,
      channels.map((c) => c.id),
    ),
  );
  const left = new Set(opts.leftOut);
  return channels.map(({ overwrites, ...c }) => ({
    ...c,
    connected: connected.has(c.id),
    leftOut: left.has(c.id),
    botCanPost: access ? botCanPost(access, overwrites, c.kind) : true,
  }));
}

/**
 * Import channels of a Discord server. With `channelIds`, only those are imported and the other new channels are
 * remembered as left out; without it, every channel not left out earlier is imported.
 */
export async function syncDiscordChannels(
  db: Db,
  connectionId: string,
  orgId: string,
  {
    guildId,
    botToken,
    audience,
    channelIds,
    leftOut = [],
  }: {
    guildId: string;
    botToken: string;
    audience: AudienceChoice;
    channelIds?: string[] | undefined;
    leftOut?: string[] | undefined;
  },
): Promise<{ imported: number; leftOut: number }> {
  const channels = await fetchImportableChannels({ guildId, botToken });
  const ticked = channelIds ? new Set(channelIds) : null;
  const skipped = new Set(leftOut);
  const chosen = channels.filter((c) => (ticked ? ticked.has(c.id) : !skipped.has(c.id)));

  const importedIds: string[] = [];
  for (const ch of chosen) {
    const row = await upsertChannel(
      db,
      {
        orgId,
        platformConnectionId: connectionId,
        platform: 'discord',
        externalId: ch.id,
        name: ch.name,
        env: audience.env ?? 'live',
      },
      {
        audienceIds: audienceIdsFor(audience, ch.id),
        spaceId: audience.spaceId,
        assignedBy: audience.assignedBy,
        keepEnv: true,
      },
    );
    importedIds.push(row.id);
  }
  await placeConnectionChannelsInHomeSpace(db, orgId, connectionId, importedIds);

  if (!ticked) return { imported: chosen.length, leftOut: leftOut.length };

  const alreadyConnected = new Set(
    await findAddedExternalIds(
      db,
      orgId,
      connectionId,
      channels.map((c) => c.id),
    ),
  );
  const nowLeftOut = channels.filter((c) => !ticked.has(c.id) && !alreadyConnected.has(c.id)).map((c) => c.id);
  await mergePlatformConnectionMeta(db, connectionId, orgId, { leftOut: nowLeftOut });
  return { imported: chosen.length, leftOut: nowLeftOut.length };
}
