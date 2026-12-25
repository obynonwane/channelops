/**
 * Telegram connector — shared ChannelOps bot model.
 *
 * ChannelOps operates one bot (TELEGRAM_BOT_TOKEN env var). Customers never
 * touch BotFather. Flow:
 *   1. Operator clicks "Add a Telegram group" → POST /invite → gets a deep link
 *   2. Operator opens t.me/<BotUsername>?startgroup=<code> on mobile → picks group
 *   3. Telegram sends /start <code> into that group — webhook auto-registers the channel
 *   4. UI polls GET /pending every 3 s and shows the detected group
 *
 * Enterprise orgs with their own bot token use the same flow but with their token
 * stored per-org in platform_connections (future: POST /connect-custom-bot).
 */

import { randomBytes } from 'crypto';
import {
  createInviteSession,
  getInviteSession,
  markInviteAsTest,
  markSessionDetected,
  type InviteSession,
} from './telegram-invites.js';
import {
  createPlatformConnection,
  deletePlatformConnection,
  findTelegramBotConnection,
  getTelegramConnectionAcrossOrgs,
  renamePlatformConnectionWithMeta,
} from '../repositories/platform-connections.js';
import {
  upsertChannel,
  findMonitoredChannelsAcrossOrgs,
  listChannelsOnPlatformAcrossOrgs,
  markChannelDisconnected,
  upsertChannelHealth,
  assignChannelToSpace,
  channelHasSpaceAssignment,
} from '../repositories/channels.js';
import { getSpace } from '../repositories/spaces.js';
import { soleOwner } from '../lib/sole-owner.js';
import { getOwnerDb } from '../database.js';
import { chatUsedByAnotherOrg, markChatSharedIfUsedElsewhere } from '../repositories/shared-chats.js';
import type { Db } from '../db/index.js';
import { platformConnections, channels } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { webAppUrl } from '../lib/web-url.js';
import { apiPublicUrl } from '../lib/public-url.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { emailConfigured, sendEmail } from './mailer.js';
import { telegramGroupConnectedEmail } from './email-templates.js';
import { channelIdsOfConnection } from './connection-channels.js';

export const WEBHOOK_UPDATES = ['message', 'my_chat_member', 'callback_query'];

// ─── shared bot token ────────────────────────────────────────────────────────

export function getSharedBotToken(): string {
  const token = process.env['TELEGRAM_BOT_TOKEN'];
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN env var is not set');
  return token;
}

export async function telegramApi(
  method: string,
  body?: Record<string, unknown>,
  token?: string,
): Promise<Record<string, unknown>> {
  const t = token ?? getSharedBotToken();
  const url = `https://api.telegram.org/bot${t}/${method}`;
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  });
  return res.json() as Promise<Record<string, unknown>>;
}

export async function getSharedBotInfo(): Promise<{ id: string; username: string }> {
  const data = await telegramApi('getMe');
  if (!data['ok']) throw new Error('Failed to fetch bot info from Telegram');
  const result = data['result'] as Record<string, unknown>;
  return { id: String(result['id']), username: String(result['username']) };
}

export async function registerSharedWebhook(apiBaseUrl: string): Promise<void> {
  const webhookUrl = `${apiBaseUrl}/webhooks/telegram`;
  const result = await telegramApi('setWebhook', {
    url: webhookUrl,
    allowed_updates: WEBHOOK_UPDATES,
    secret_token: process.env['TELEGRAM_WEBHOOK_SECRET'],
  });
  if (!result['ok']) {
    throw new Error(`Failed to register Telegram webhook: ${String(result['description'])}`);
  }
}

/**
 * Registers the shared bot's webhook at start so every deploy points Telegram at the current address and secret.
 * Telegram keeps one webhook per bot, so only a production build registers it, and each environment needs its own bot.
 * Never throws: a Telegram outage must not stop the API from starting.
 */
export { createInviteSession, getInviteSession, markInviteAsTest, markSessionDetected };

async function sendGroupDetectedEmail(to: string, groupName: string, channelId: string): Promise<void> {
  if (!emailConfigured()) return;
  const appUrl = webAppUrl('http://localhost:3000');
  await sendEmail({
    to,
    subject: `Telegram group detected: ${groupName}`,
    html: telegramGroupConnectedEmail({ groupName, channelUrl: `${appUrl}/channels/${channelId}` }),
  }).catch(() => {
    /* non-fatal */
  });
}

// ─── org-level platform_connection helper ────────────────────────────────────

/**
 * Get or create the single shared-bot platform_connection for an org.
 * Returns the connection id.
 */
export async function getOrCreateTelegramConnection(db: Db, orgId: string, botUsername: string): Promise<string> {
  const existing = await db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram')),
  });
  if (existing) return existing.id;

  const conn = await createPlatformConnection(db, {
    orgId,
    platform: 'telegram',
    name: `@${botUsername}`,
    status: 'active',
    meta: { sharedBot: true, botUsername },
  });
  return conn.id;
}

/**
 * The Space is looked up again here: the invite is held in memory and the Space may have been removed since. A group
 * that already has a Space keeps it, and a failure here must not stop the group being confirmed: the channel exists
 * and can be assigned from the channels page.
 */
async function assignInvitedChannelToSpace(db: Db, session: InviteSession, channelId: string): Promise<void> {
  if (!session.spaceId || !session.createdBy) return;
  try {
    if (await channelHasSpaceAssignment(db, channelId)) return;
    const space = await getSpace(db, session.spaceId, session.orgId);
    if (!space) return;
    await assignChannelToSpace(db, channelId, space.id, session.createdBy);
  } catch (err) {
    console.error('Could not assign the invited Telegram group to its Space', err);
  }
}

// ─── auto-register a group when the bot receives /start <code> ───────────────

/** A failure here must not stop the group being confirmed; the group is simply not marked shared. */
async function markSharedChat(orgId: string, chatId: string): Promise<void> {
  try {
    await markChatSharedIfUsedElsewhere(getOwnerDb(), orgId, 'telegram', chatId);
  } catch (err) {
    console.error('[Telegram] could not check whether the group is shared:', err);
  }
}

const ADD_A_GROUP_STEPS =
  'In ChannelOps, open Integrations → Platforms and choose Add a group on the Telegram card. Pick an audience and press Get the link. Copy the message it shows you, which ends with a code, and send all of it in this group.';

const OLD_INVITE_MESSAGE = 'Open ChannelOps and start the invite again so you can pick an audience.';

/**
 * Links the invited group. A live invite with no audience (made before audiences existed), or whose audience was deleted
 * since, asks the group to start the invite again. A test invite needs no audience.
 */
async function registerInvitedChannel(
  db: Db,
  { session, chatId, groupName, bot }: { session: InviteSession; chatId: string; groupName: string; bot?: CustomBot },
) {
  if (session.audienceIds.length > 0 || session.env === 'test') {
    const connectionId = bot
      ? bot.connectionId
      : await getOrCreateTelegramConnection(db, session.orgId, (await getSharedBotInfo()).username);
    try {
      return await upsertChannel(
        db,
        {
          orgId: session.orgId,
          platformConnectionId: connectionId,
          platform: 'telegram',
          externalId: chatId,
          name: groupName,
          env: session.env ?? 'live',
        },
        { audienceIds: session.audienceIds },
      );
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('does not belong'))) throw err;
    }
  }
  await sendBotMessage(chatId, OLD_INVITE_MESSAGE, bot?.token);
  return null;
}

export async function handleStartCommand(
  db: Db,
  code: string,
  chatId: string,
  chatTitle: string,
  bot?: CustomBot,
): Promise<{ channelId: string } | null> {
  const session = getInviteSession(code);
  if (!session) return null;
  if (bot && session.orgId !== bot.orgId) return null;
  const groupName = chatTitle || `Group ${chatId}`;
  const channel = await registerInvitedChannel(db, { session, chatId, groupName, ...(bot && { bot }) });
  if (!channel) return null;

  await markSharedChat(session.orgId, chatId);
  markSessionDetected(code, channel.id);
  await assignInvitedChannelToSpace(db, session, channel.id);
  await sendBotMessage(chatId, 'ChannelOps is now connected to this group. 🎉', bot?.token);

  if (session.notifyEmail) {
    await sendGroupDetectedEmail(session.notifyEmail, groupName, channel.id);
  }

  return { channelId: channel.id };
}

// ─── send a message from the bot to a chat (non-fatal) ───────────────────────

export async function sendBotMessage(chatId: string, text: string, token?: string): Promise<void> {
  try {
    await telegramApi('sendMessage', { chat_id: chatId, text }, token);
  } catch {
    // Non-fatal — confirmation message failure should not break registration
  }
}

// ─── handle my_chat_member events (bot added as admin/member) ────────────────

export async function handleMyChatMember(
  db: Db,
  status: string,
  chatId: string,
  chatTitle: string,
): Promise<{ channelId: string } | null> {
  if (status === 'kicked' || status === 'left') return null;
  if (status !== 'administrator' && status !== 'member') return null;

  // Check if this group is already registered to any org
  const allConns = await db
    .select({ id: platformConnections.id, orgId: platformConnections.orgId })
    .from(platformConnections)
    .where(eq(platformConnections.platform, 'telegram'));

  for (const conn of allConns) {
    const existing = await db.query.channels.findFirst({
      where: and(eq(channels.platformConnectionId, conn.id), eq(channels.externalId, chatId)),
    });
    if (existing) {
      await sendBotMessage(chatId, 'ChannelOps is now connected to this group. 🎉');
      return { channelId: existing.id };
    }
  }

  // Adding the bot proves nothing about who added it, so a chat is linked only by /start or /connect with an invite code.
  await sendBotMessage(
    chatId,
    `The ChannelOps bot is here. If you added it with the link from ChannelOps, this group links in a few seconds. If not, link it by hand. ${ADD_A_GROUP_STEPS}`,
  );
  return null;
}

// ─── handle /connect without a code ──────────────────────────────────────────

export async function handleConnectWithoutCode(db: Db, chatId: string): Promise<void> {
  const allConns = await db
    .select({ id: platformConnections.id })
    .from(platformConnections)
    .where(eq(platformConnections.platform, 'telegram'));

  for (const conn of allConns) {
    const chan = await db.query.channels.findFirst({
      where: and(eq(channels.platformConnectionId, conn.id), eq(channels.externalId, chatId)),
    });
    if (chan) {
      await sendBotMessage(
        chatId,
        'ChannelOps is already connected to this group. Reconnect from your ChannelOps dashboard if needed.',
      );
      return;
    }
  }
  await sendBotMessage(
    chatId,
    `This group is not linked yet. ${ADD_A_GROUP_STEPS} Sending just the command without a code does not work.`,
  );
}

// ─── a bot of the organisation's own (custom, or managed by ChannelOps) ──────

/** A connected bot of the organisation's own, with its token decrypted. */
export interface CustomBot {
  connectionId: string;
  orgId: string;
  token: string;
}

export function newWebhookSecret(): string {
  return randomBytes(32).toString('hex');
}

/** What the connection keeps about a bot of the organisation's own. The token and webhook secret are saved encrypted. */
export function customBotMeta(
  botUsername: string,
  botToken: string,
  webhookSecret: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...extra,
    sharedBot: false,
    botUsername,
    token: encryptSecret(botToken),
    webhookSecret: encryptSecret(webhookSecret),
  };
}

export async function registerCustomBotWebhook(
  botToken: string,
  connectionId: string,
  webhookSecret: string,
): Promise<void> {
  const result = await telegramApi(
    'setWebhook',
    {
      url: `${apiPublicUrl()}/webhooks/telegram/${connectionId}`,
      allowed_updates: WEBHOOK_UPDATES,
      secret_token: webhookSecret,
    },
    botToken,
  );
  if (!result['ok']) {
    throw new Error(`Telegram would not accept the webhook for this bot: ${String(result['description'])}`);
  }
}

export type ConnectCustomBotResult =
  { ok: true; connectionId: string; botUsername: string } | { ok: false; status: 400 | 502; error: string };

function withoutBotSecrets(meta: unknown): Record<string, unknown> {
  const rest = { ...((meta ?? {}) as Record<string, unknown>) };
  delete rest['token'];
  delete rest['customBotToken'];
  delete rest['webhookSecret'];
  return rest;
}

/** Connect the organisation's own bot: verify the token, save it encrypted, and point the bot's webhook at this server. */
export async function connectCustomBot(db: Db, orgId: string, botToken: string): Promise<ConnectCustomBotResult> {
  const check = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const data = (await check.json()) as Record<string, unknown>;
  if (!data['ok']) return { ok: false, status: 400, error: 'Invalid bot token — could not verify with Telegram.' };
  const botUsername = String((data['result'] as Record<string, unknown>)['username'] ?? '');

  const secret = newWebhookSecret();
  const existing = await findTelegramBotConnection(db, orgId, botUsername);
  const meta = customBotMeta(botUsername, botToken, secret, withoutBotSecrets(existing?.meta));

  if (existing) {
    const previousToken = ownBotTokenOf(existing.meta);
    await renamePlatformConnectionWithMeta(db, existing.id, orgId, `@${botUsername}`, meta);
    try {
      await registerCustomBotWebhook(botToken, existing.id, secret);
    } catch (err) {
      await renamePlatformConnectionWithMeta(
        db,
        existing.id,
        orgId,
        existing.name,
        (existing.meta ?? {}) as Record<string, unknown>,
      );
      return { ok: false, status: 502, error: (err as Error).message };
    }
    if (previousToken && previousToken !== botToken) await removeCustomBotWebhook(previousToken).catch(() => undefined);
    return { ok: true, connectionId: existing.id, botUsername };
  }

  const conn = await createPlatformConnection(db, {
    orgId,
    platform: 'telegram',
    name: `@${botUsername}`,
    status: 'active',
    meta,
  });
  try {
    await registerCustomBotWebhook(botToken, conn.id, secret);
  } catch (err) {
    await deletePlatformConnection(db, conn.id, orgId);
    return { ok: false, status: 502, error: (err as Error).message };
  }
  return { ok: true, connectionId: conn.id, botUsername };
}

export async function removeCustomBotWebhook(botToken: string): Promise<void> {
  await telegramApi('deleteWebhook', {}, botToken);
}

export type DisconnectOwnBotResult = { ok: true; groupsKept: boolean } | { ok: false; status: 400; error: string };

/**
 * Disconnect the organisation's own bot. A connection with groups cannot be deleted (channels and their history refer
 * to it), so it goes back to the shared-bot state that connecting an own bot converted it from; one with no groups is deleted.
 */
export async function disconnectOwnBot(
  db: Db,
  orgId: string,
  conn: { id: string; meta: unknown },
): Promise<DisconnectOwnBotResult> {
  const token = ownBotTokenOf(conn.meta);
  if (!token) {
    return {
      ok: false,
      status: 400,
      error: 'This connection uses the ChannelOps bot, so there is no bot of your own to disconnect.',
    };
  }
  await removeCustomBotWebhook(token).catch(() => undefined);

  const groupIds = await channelIdsOfConnection(db, orgId, conn.id);
  if (groupIds.length === 0) {
    await deletePlatformConnection(db, conn.id, orgId);
    return { ok: true, groupsKept: false };
  }

  const shared = await getSharedBotInfo().catch(() => undefined);
  const meta = withoutBotSecrets(conn.meta);
  delete meta['botUsername'];
  delete meta['managedByChannelOps'];
  await renamePlatformConnectionWithMeta(db, conn.id, orgId, shared ? `@${shared.username}` : 'Telegram', {
    ...meta,
    sharedBot: true,
    ...(shared && { botUsername: shared.username }),
  });
  for (const groupId of groupIds) await upsertChannelHealth(db, groupId, 'disconnected');
  return { ok: true, groupsKept: true };
}

/** The decrypted token of the organisation's own bot, if the connection is one. */
export function ownBotTokenOf(meta: unknown): string | undefined {
  const m = (meta ?? {}) as Record<string, unknown>;
  const encrypted = m['sharedBot'] === false ? (m['token'] ?? m['customBotToken']) : undefined;
  return typeof encrypted === 'string' && encrypted !== '' ? decryptSecret(encrypted) : undefined;
}

/** The username to show for an organisation's own bot, if the connection is one. */
export function ownBotUsernameOf(meta: unknown): string | undefined {
  const m = (meta ?? {}) as Record<string, unknown>;
  return m['sharedBot'] === false && typeof m['botUsername'] === 'string' ? m['botUsername'] : undefined;
}

/** What a client may see of a connection. Never the token or the webhook secret. */
export function publicConnectionMeta(meta: unknown): Record<string, unknown> {
  const m = (meta ?? {}) as Record<string, unknown>;
  return {
    sharedBot: m['sharedBot'],
    botUsername: m['botUsername'],
    botDisplayName: m['botDisplayName'],
    managedByChannelOps: m['managedByChannelOps'],
  };
}

/** The bot behind a webhook call, with its webhook secret. Cross-organisation: the secret is checked before the organisation is trusted. */
export async function getCustomBotForWebhook(
  db: Db,
  connectionId: string,
): Promise<(CustomBot & { webhookSecret: string }) | null> {
  const conn = await getTelegramConnectionAcrossOrgs(db, connectionId);
  const meta = (conn?.meta ?? {}) as Record<string, unknown>;
  const token = ownBotTokenOf(meta);
  const secret = meta['webhookSecret'];
  if (!conn || !token || typeof secret !== 'string' || secret === '') return null;
  return { connectionId: conn.id, orgId: conn.orgId, token, webhookSecret: decryptSecret(secret) };
}

export interface TelegramMessage {
  text: string;
  chatId: string;
  chatTitle: string;
  chatType: string;
  msgId: string;
  senderId: string;
  senderName: string;
}

function asText(value: unknown): string {
  return value == null ? '' : String(value);
}

export function readTelegramMessage(message: Record<string, unknown>): TelegramMessage {
  const chat = (message['chat'] ?? {}) as Record<string, unknown>;
  const from = (message['from'] ?? {}) as Record<string, unknown>;
  const fullName = [from['first_name'], from['last_name']].filter(Boolean).join(' ');
  return {
    text: typeof message['text'] === 'string' ? message['text'] : '',
    chatId: asText(chat['id']),
    chatTitle: asText(chat['title'] ?? chat['first_name']),
    chatType: asText(chat['type']),
    msgId: asText(message['message_id']),
    senderId: asText(from['id']),
    senderName: fullName || asText(from['username']),
  };
}

/** The code in "/start <code>" (groups only) or "/connect <code>". */
export function inviteCodeFrom(text: string, chatType: string): string | undefined {
  const connect = text.match(/^\/connect(?:@\S+)?\s+([A-Za-z0-9]+)/);
  if (connect) return connect[1];
  const start = text.match(/^\/start(?:@\S+)?\s+([A-Za-z0-9]+)/);
  return start && chatType !== 'private' ? start[1] : undefined;
}

async function ingestForBot(db: Db, bot: CustomBot, m: TelegramMessage): Promise<void> {
  const known = (await findMonitoredChannelsAcrossOrgs(db, 'telegram', m.chatId)).filter(
    (c) => c.platformConnectionId === bot.connectionId,
  );
  const chan = soleOwner(known);
  if (!chan) return;
  const { ingestMessage } = await import('./monitoring.js');
  await ingestMessage(db, {
    orgId: chan.orgId,
    platform: 'telegram',
    externalChannelId: m.chatId,
    externalMsgId: m.msgId,
    senderId: m.senderId,
    senderName: m.senderName,
    body: m.text,
  });
}

async function handleCustomBotMessage(db: Db, bot: CustomBot, message: Record<string, unknown>): Promise<void> {
  const m = readTelegramMessage(message);
  const code = inviteCodeFrom(m.text, m.chatType);
  if (code) {
    await handleStartCommand(db, code, m.chatId, m.chatTitle, bot);
  } else if (m.chatId && m.text.trim()) {
    await ingestForBot(db, bot, m);
  }
}

async function handleCustomBotMembership(db: Db, bot: CustomBot, member: Record<string, unknown>): Promise<void> {
  const newMember = (member['new_chat_member'] ?? {}) as Record<string, unknown>;
  const status = asText(newMember['status']);
  const chatId = asText(((member['chat'] ?? {}) as Record<string, unknown>)['id']);
  if (status !== 'kicked' && status !== 'left') return;
  if (!chatId) return;
  const chans = await listChannelsOnPlatformAcrossOrgs(db, 'telegram', chatId);
  for (const chan of chans) {
    if (chan.platformConnectionId === bot.connectionId) await markChannelDisconnected(db, chan.id);
  }
}

/**
 * An update sent to a bot of the organisation's own. It only ever acts for that bot's organisation: a group is linked by
 * an invite code of that organisation, messages are read only for that bot's channels, and being removed from a group
 * marks that bot's channel disconnected.
 */
export async function handleCustomBotUpdate(db: Db, bot: CustomBot, update: Record<string, unknown>): Promise<void> {
  const message = update['message'] as Record<string, unknown> | undefined;
  if (message) await handleCustomBotMessage(db, bot, message);
  const member = update['my_chat_member'] as Record<string, unknown> | undefined;
  if (member) await handleCustomBotMembership(db, bot, member);
}

// ─── manual channel addition (fallback / Enterprise) ─────────────────────────

export async function addTelegramChannel(
  db: Db,
  orgId: string,
  {
    chatId,
    chatName,
    env,
    audienceIds,
    connectionId: chosenConnectionId,
  }: { chatId: string; chatName: string; env: 'live' | 'test'; audienceIds: string[]; connectionId?: string },
) {
  if (await chatUsedByAnotherOrg(getOwnerDb(), orgId, 'telegram', chatId)) {
    throw new Error(
      'Another company already uses this group. Add the bot to the group and use your invite code there.',
    );
  }
  const connectionId =
    chosenConnectionId ?? (await getOrCreateTelegramConnection(db, orgId, (await getSharedBotInfo()).username));
  return upsertChannel(
    db,
    {
      orgId,
      platformConnectionId: connectionId,
      platform: 'telegram',
      externalId: chatId,
      name: chatName,
      env,
    },
    { audienceIds },
  );
}

/** Update the bot's display name and About text. */
export async function setTelegramBotBranding(displayName: string, aboutText: string, token?: string): Promise<void> {
  for (const [method, body] of [
    ['setMyName', { name: displayName }],
    ['setMyShortDescription', { short_description: aboutText }],
  ] as const) {
    const reply = await telegramApi(method, body, token);
    if (!reply['ok']) throw new Error(String(reply['description'] ?? 'Telegram did not accept the bot name'));
  }
}

/** Set the bot's profile picture (Bot API 9.4 `setMyProfilePhoto`, JPG only). Throws a message without the token. */
export async function setTelegramBotPicture(jpg: Buffer, token: string): Promise<void> {
  const form = new FormData();
  form.set('photo', JSON.stringify({ type: 'static', photo: 'attach://logo' }));
  form.set('logo', new Blob([new Uint8Array(jpg)], { type: 'image/jpeg' }), 'logo.jpg');
  const res = await fetch(`https://api.telegram.org/bot${token}/setMyProfilePhoto`, { method: 'POST', body: form });
  const data = (await res.json()) as { ok?: boolean; description?: string };
  if (!data.ok) throw new Error(data.description ?? 'Telegram did not accept the picture');
}
