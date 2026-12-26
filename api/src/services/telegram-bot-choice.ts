import type { Db } from '../db/index.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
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

/** The token of the bot a chat is added with: the organisation's own bot when one is chosen, else the shared bot. */
export async function botTokenFor(db: Db, orgId: string, connectionId: string | undefined): Promise<string> {
  const conn = connectionId ? await getPlatformConnection(db, connectionId, orgId) : null;
  return (conn && ownBotTokenOf(conn.meta)) ?? getSharedBotToken();
}
