import type { Db } from '../db/index.js';
import { findConnectionForPlatform, getPlatformConnection } from '../repositories/platform-connections.js';
import { getSharedBotToken, ownBotTokenOf } from './telegram-connector.js';

/** The organisation's own active Telegram bot with this id, or null when it is not one. */
export async function telegramBotOfOrg(
  db: Db,
  orgId: string,
  connectionId: string,
): Promise<{ connectionId: string; username: string } | null> {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn || conn.platform !== 'telegram' || conn.status !== 'active') return null;
  const username = (conn.meta as { botUsername?: unknown } | null)?.botUsername;
  return typeof username === 'string' && username !== '' ? { connectionId: conn.id, username } : null;
}

/** The token of the bot a chat is added with: the chosen connection's own bot, else the organisation's connection, else the shared bot. */
export async function botTokenFor(db: Db, orgId: string, connectionId: string | undefined): Promise<string> {
  const conn = connectionId
    ? await getPlatformConnection(db, connectionId, orgId)
    : await findConnectionForPlatform(db, orgId, 'telegram');
  return (conn && ownBotTokenOf(conn.meta)) ?? getSharedBotToken();
}
