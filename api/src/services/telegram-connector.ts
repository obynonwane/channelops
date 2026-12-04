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

import { randomUUID } from 'crypto';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel, assignChannelToSpace } from '../repositories/channels.js';
import { getSpace } from '../repositories/spaces.js';
import { assertChannelLimit } from '../repositories/plan-limits.js';
import type { Db } from '../db/index.js';
import { platformConnections, channels } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { webAppUrl } from '../lib/web-url.js';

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
    allowed_updates: ['message', 'my_chat_member'],
    secret_token: process.env['TELEGRAM_WEBHOOK_SECRET'],
  });
  if (!result['ok']) {
    throw new Error(`Failed to register Telegram webhook: ${String(result['description'])}`);
  }
}

// ─── invite sessions (in-memory, 24-hour TTL per PRD) ────────────────────────

interface InviteSession {
  orgId: string;
  spaceId: string | null;
  expiresAt: number;
  notifyEmail: string | null;
  createdBy: string | null;
  detectedChannelId?: string; // set when the group is auto-registered
}

const inviteSessions = new Map<string, InviteSession>();

// Prune expired sessions every 10 minutes.
setInterval(() => {
  const now = Date.now();
  for (const [code, session] of inviteSessions) {
    if (now > session.expiresAt) inviteSessions.delete(code);
  }
}, 10 * 60_000);

export function createInviteSession(
  orgId: string,
  spaceId: string | null,
  notifyEmail: string | null = null,
  createdBy: string | null = null,
): string {
  const code = randomUUID().replace(/-/g, '').slice(0, 16); // short alphanumeric
  inviteSessions.set(code, {
    orgId,
    spaceId,
    expiresAt: Date.now() + 24 * 60 * 60_000,
    notifyEmail,
    createdBy,
  });
  return code;
}

async function sendGroupDetectedEmail(to: string, groupName: string, channelId: string): Promise<void> {
  const apiKey = process.env['RESEND_API_KEY'];
  if (!apiKey) return;
  const appUrl = webAppUrl('http://localhost:3000');
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
      to,
      subject: `Telegram group detected: ${groupName}`,
      html: `<p>Your Telegram invite link was accepted.</p><p><strong>${groupName}</strong> is now connected to ChannelOps.</p><p><a href="${appUrl}/channels/${channelId}">View channel →</a></p>`,
    }),
  }).catch(() => {
    /* non-fatal */
  });
}

export function getInviteSession(code: string): InviteSession | undefined {
  const session = inviteSessions.get(code);
  if (!session) return undefined;
  if (Date.now() > session.expiresAt) {
    inviteSessions.delete(code);
    return undefined;
  }
  return session;
}

export function markSessionDetected(code: string, channelId: string): void {
  const session = inviteSessions.get(code);
  if (session) session.detectedChannelId = channelId;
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

/** The Space is looked up again here: the invite is held in memory and the Space may have been removed since. */
async function assignInvitedChannelToSpace(db: Db, session: InviteSession, channelId: string): Promise<void> {
  if (!session.spaceId || !session.createdBy) return;
  const space = await getSpace(db, session.spaceId, session.orgId);
  if (!space) return;
  await assignChannelToSpace(db, channelId, space.id, session.createdBy);
}

// ─── auto-register a group when the bot receives /start <code> ───────────────

export async function handleStartCommand(
  db: Db,
  code: string,
  chatId: string,
  chatTitle: string,
): Promise<{ channelId: string } | null> {
  const session = getInviteSession(code);
  if (!session) return null;

  await assertChannelLimit(db, session.orgId);

  const { id: botId, username: botUsername } = await getSharedBotInfo();
  void botId;

  const connectionId = await getOrCreateTelegramConnection(db, session.orgId, botUsername);

  const channel = await upsertChannel(db, {
    orgId: session.orgId,
    platformConnectionId: connectionId,
    platform: 'telegram',
    externalId: chatId,
    name: chatTitle || `Group ${chatId}`,
    env: 'live',
  });

  markSessionDetected(code, channel.id);
  await assignInvitedChannelToSpace(db, session, channel.id);
  await sendBotMessage(chatId, 'ChannelOps is now connected to this group. 🎉');

  if (session.notifyEmail) {
    await sendGroupDetectedEmail(session.notifyEmail, chatTitle || `Group ${chatId}`, channel.id);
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

  // Not registered — find first pending invite session without a detected channel
  let matchedCode: string | null = null;
  let matchedOrgId: string | null = null;
  for (const [code, session] of inviteSessions) {
    if (!session.detectedChannelId && Date.now() < session.expiresAt) {
      matchedCode = code;
      matchedOrgId = session.orgId;
      break;
    }
  }

  if (!matchedCode || !matchedOrgId) {
    await sendBotMessage(
      chatId,
      'ChannelOps bot added. To link this group to your account, use the group invite link from your ChannelOps dashboard.',
    );
    return null;
  }

  try {
    await assertChannelLimit(db, matchedOrgId);
  } catch (err) {
    await sendBotMessage(chatId, String(err));
    return null;
  }

  const { username: botUsername } = await getSharedBotInfo();
  const connectionId = await getOrCreateTelegramConnection(db, matchedOrgId, botUsername);
  const channel = await upsertChannel(db, {
    orgId: matchedOrgId,
    platformConnectionId: connectionId,
    platform: 'telegram',
    externalId: chatId,
    name: chatTitle || `Group ${chatId}`,
    env: 'live',
  });
  markSessionDetected(matchedCode, channel.id);
  const matchedSession = inviteSessions.get(matchedCode);
  if (matchedSession) await assignInvitedChannelToSpace(db, matchedSession, channel.id);
  await sendBotMessage(chatId, 'ChannelOps is now connected to this group. 🎉');

  if (matchedSession?.notifyEmail) {
    await sendGroupDetectedEmail(matchedSession.notifyEmail, chatTitle || `Group ${chatId}`, channel.id);
  }

  return { channelId: channel.id };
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
    'To link this group to your ChannelOps account, use the group invite link from your dashboard.',
  );
}

// ─── manual channel addition (fallback / Enterprise) ─────────────────────────

export async function addTelegramChannel(
  db: Db,
  orgId: string,
  chatId: string,
  chatName: string,
  env: 'live' | 'test' = 'live',
) {
  await assertChannelLimit(db, orgId);
  const { username: botUsername } = await getSharedBotInfo();
  const connectionId = await getOrCreateTelegramConnection(db, orgId, botUsername);
  return upsertChannel(db, {
    orgId,
    platformConnectionId: connectionId,
    platform: 'telegram',
    externalId: chatId,
    name: chatName,
    env,
  });
}

/** Update bot display name and about text — Growth+ plan only. */
export async function setTelegramBotBranding(displayName: string, aboutText: string, token?: string): Promise<void> {
  await Promise.all([
    telegramApi('setMyName', { name: displayName }, token),
    telegramApi('setMyShortDescription', { short_description: aboutText }, token),
  ]);
}
