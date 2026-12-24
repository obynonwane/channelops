import { and, eq } from 'drizzle-orm';
import { channelConnections, connectionBrandings, decryptSecret, reminderTargets, type createDb } from '../db/index.js';
import { connectionToken } from './telegram-token.js';

type Db = ReturnType<typeof createDb>;
type Via = Record<string, string> | null | undefined;
type Look = { displayName: string | null; logoUrl: string | null };

export const NOT_IN_GROUP = 'The bot is not in this group. Add it there, then try again.';
export const NO_BOT_HERE = 'No bot or app can send here.';

const GONE = /chat not found|kicked|not a member|was blocked|bot is not|have no rights|user not found|forbidden/i;
const IN_GROUP = ['creator', 'administrator', 'member'];

/** The bot or app chosen for the channel's platform, else the channel's own connection. */
export const connectionIdFor = (channel: { platform: string; platformConnectionId: string }, via: Via) =>
  via?.[channel.platform] ?? channel.platformConnectionId;

const pick = (...values: Array<string | null | undefined>) => values.find((v) => v != null && v.trim() !== '') ?? null;

type LookRow = { spaceId: string | null; displayName: string | null; logoUrl: string | null };

// One announcement asks for the same bot's looks once per channel; a short cache keeps that to one query.
const LOOK_TTL_MS = 5_000;
const lookCache = new Map<string, { at: number; rows: LookRow[] }>();

export function clearLookCache(): void {
  lookCache.clear();
}

async function lookRows(db: Db, orgId: string, connectionId: string): Promise<LookRow[]> {
  const key = `${orgId}:${connectionId}`;
  const hit = lookCache.get(key);
  if (hit && Date.now() - hit.at < LOOK_TTL_MS) return hit.rows;
  const rows = await db
    .select({
      spaceId: connectionBrandings.spaceId,
      displayName: connectionBrandings.displayName,
      logoUrl: connectionBrandings.logoUrl,
    })
    .from(connectionBrandings)
    .where(and(eq(connectionBrandings.orgId, orgId), eq(connectionBrandings.connectionId, connectionId)));
  const now = Date.now();
  for (const [k, v] of lookCache) if (now - v.at >= LOOK_TTL_MS) lookCache.delete(k);
  lookCache.set(key, { at: now, rows });
  return rows;
}

/** The Space's look, else the bot or app's, else the organisation's. */
export async function resolveLook(
  db: Db,
  ids: { orgId: string; connectionId: string; spaceId: string | null },
  org: Look,
): Promise<Look> {
  const rows = await lookRows(db, ids.orgId, ids.connectionId);
  const space = ids.spaceId ? rows.find((r) => r.spaceId === ids.spaceId) : undefined;
  const own = rows.find((r) => r.spaceId === null);
  return {
    displayName: pick(space?.displayName, own?.displayName, org.displayName),
    logoUrl: pick(space?.logoUrl, own?.logoUrl, org.logoUrl),
  };
}

/** A failed read of the look sends under the organisation's, as reminders do. */
export async function lookOrOrg(
  db: Db,
  ids: { orgId: string; connectionId: string; spaceId: string | null; org: Look },
): Promise<Look> {
  try {
    return await resolveLook(db, ids, ids.org);
  } catch (err) {
    console.error(`[send] could not read the look of ${ids.connectionId}, using the organisation's:`, err);
    return ids.org;
  }
}

type MemberAnswer = {
  ok?: boolean;
  error_code?: number;
  description?: string;
  result?: { status?: string; is_member?: boolean };
};

const refusedMembership = (data: MemberAnswer) =>
  (data.error_code === 400 || data.error_code === 403) && GONE.test(data.description ?? '');

function presenceOf(data: MemberAnswer): 'present' | 'absent' | 'unknown' {
  if (!data.ok) return refusedMembership(data) ? 'absent' : 'unknown';
  if (!data.result) return 'unknown';
  const status = data.result?.status ?? '';
  const member = status === 'restricted' && data.result?.is_member === true;
  return IN_GROUP.includes(status) || member ? 'present' : 'absent';
}

async function askSlack(token: string, channelId: string): Promise<'present' | 'absent' | 'unknown'> {
  try {
    const res = await fetch(`https://slack.com/api/conversations.info?channel=${encodeURIComponent(channelId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      channel?: { is_member?: boolean; is_private?: boolean };
    };
    if (data.ok)
      return data.channel?.is_member === true ? 'present' : data.channel?.is_private === true ? 'absent' : 'unknown';
    return data.error === 'channel_not_found' || data.error === 'not_in_channel' ? 'absent' : 'unknown';
  } catch {
    return 'unknown';
  }
}

async function askTelegram(token: string, chatId: string): Promise<'present' | 'absent' | 'unknown'> {
  const botId = token.split(':')[0];
  if (!botId || !/^\d+$/.test(botId)) return 'unknown';
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getChatMember`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, user_id: Number(botId) }),
      signal: AbortSignal.timeout(8000),
    });
    return presenceOf((await res.json()) as MemberAnswer);
  } catch {
    return 'unknown';
  }
}

const REUSE_MS = 10 * 60 * 1000;

type Link = { presence: string; checkedAt: Date | null } | undefined;

export async function linkOf(db: Db, channelId: string, connectionId: string): Promise<Link> {
  const [row] = await db
    .select({ presence: channelConnections.presence, checkedAt: channelConnections.checkedAt })
    .from(channelConnections)
    .where(and(eq(channelConnections.channelId, channelId), eq(channelConnections.connectionId, connectionId)))
    .limit(1);
  return row;
}

const recentlyPresent = (link: Link) =>
  link?.presence === 'present' && link.checkedAt != null && Date.now() - link.checkedAt.getTime() < REUSE_MS;

async function askPlatform(
  channel: { platform: string; externalId: string },
  meta: unknown,
): Promise<'present' | 'absent' | 'unknown'> {
  if (channel.platform !== 'telegram' && channel.platform !== 'slack') return 'unknown';
  const stored = connectionToken(channel.platform, meta as Record<string, unknown> | null);
  const fallback = channel.platform === 'telegram' ? (process.env['TELEGRAM_BOT_TOKEN'] ?? '') : '';
  const token = stored ? decryptSecret(stored) : fallback;
  if (!token) return 'unknown';
  return channel.platform === 'slack' ? askSlack(token, channel.externalId) : askTelegram(token, channel.externalId);
}

/**
 * Re-checks at send time that the bot is in the group, unless it was found there in the last ten minutes. Only a
 * definite "no" stops the send, and the answer is stored so the screens show it. Returns the plain reason, or null to send.
 */
export async function presenceFailure(
  db: Db,
  channel: { id: string; orgId: string; platform: string; externalId: string },
  conn: { id: string; meta: unknown },
  link: Link,
): Promise<string | null> {
  if (recentlyPresent(link)) return null;
  const presence = await askPlatform(channel, conn.meta);
  if (presence === 'unknown') return null;
  await db
    .insert(channelConnections)
    .values({ orgId: channel.orgId, channelId: channel.id, connectionId: conn.id, presence, checkedAt: new Date() })
    .onConflictDoUpdate({
      target: [channelConnections.channelId, channelConnections.connectionId],
      set: { presence, checkedAt: new Date() },
    });
  return presence === 'absent' ? NOT_IN_GROUP : null;
}

/**
 * Only when a bot or app was chosen for this platform: it must still be in the group (or linked, off Telegram).
 * Returns the plain reason, or null to send. A default send is not checked here.
 */
export async function chosenBotProblem(
  db: Db,
  via: Via,
  channel: { id: string; orgId: string; platform: string; externalId: string; platformConnectionId?: string | null },
  conn: { id: string; meta: unknown },
): Promise<string | null> {
  if (!via?.[channel.platform]) return null;
  const link = await linkOf(db, channel.id, conn.id);
  if (channel.platform === 'slack' && link === undefined && conn.id !== channel.platformConnectionId)
    return NO_BOT_HERE;
  if (channel.platform === 'telegram' || channel.platform === 'slack') return presenceFailure(db, channel, conn, link);
  return link === undefined || link.presence === 'absent' ? NO_BOT_HERE : null;
}

/** A chosen bot or app must belong to the same organisation and platform as the channel. */
export const ownsChannelsOf = (
  conn: { orgId: string; platform: string },
  orgId: string,
  channel: { platform: string },
) => conn.orgId === orgId && conn.platform === channel.platform;

/** A reminder round leaves out a group the chosen bot is not in; the reason is logged and the target stays pending. */
export async function skipsChosenBot(
  db: Db,
  via: Via,
  channel: { id: string; orgId: string; platform: string; externalId: string },
  conn: { id: string; meta: unknown },
  target: { id: string; sendCount: number },
): Promise<boolean> {
  const reason = await chosenBotProblem(db, via, channel, conn);
  if (!reason) return false;
  console.error(`[reminders] not sending to channel ${channel.id}: ${reason}`);
  await db
    .update(reminderTargets)
    .set({ sendCount: target.sendCount + 1 })
    .where(eq(reminderTargets.id, target.id));
  return true;
}
