import { and, eq, inArray, isNull } from 'drizzle-orm';
import { channels } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

/**
 * Cross-organisation (ADR 0025): run it with the owner connection. When another organisation also has this chat in use,
 * every in-use channel for the chat is marked shared. It answers only yes or no, never which organisation it is.
 */
export async function markChatSharedIfUsedElsewhere(
  ownerDb: Db,
  orgId: string,
  platform: Platform,
  externalId: string,
): Promise<boolean> {
  const rows = await ownerDb
    .select({ id: channels.id, orgId: channels.orgId })
    .from(channels)
    .where(and(eq(channels.platform, platform), eq(channels.externalId, externalId), isNull(channels.removedAt)));
  if (!rows.some((r) => r.orgId !== orgId)) return false;
  await ownerDb
    .update(channels)
    .set({ isShared: true })
    .where(
      inArray(
        channels.id,
        rows.map((r) => r.id),
      ),
    );
  return true;
}

/** Cross-organisation (ADR 0025): run it with the owner connection. True when another organisation has this chat in use. */
export async function chatUsedByAnotherOrg(
  ownerDb: Db,
  orgId: string,
  platform: Platform,
  externalId: string,
): Promise<boolean> {
  const rows = await ownerDb
    .select({ orgId: channels.orgId })
    .from(channels)
    .where(and(eq(channels.platform, platform), eq(channels.externalId, externalId), isNull(channels.removedAt)));
  return rows.some((r) => r.orgId !== orgId);
}
