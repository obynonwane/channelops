import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { blockList, createDb, deliveryLog } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

/** The block-list entry that covers this address on this platform, if any. An email address is compared without regard to case. */
export async function blockedEntry(db: Db, orgId: string, address: string, platform: 'email' | 'sms') {
  const same =
    platform === 'email'
      ? sql`lower(${blockList.identifier}) = ${address.toLowerCase()}`
      : eq(blockList.identifier, address);
  return db.query.blockList.findFirst({
    where: and(eq(blockList.orgId, orgId), same, or(eq(blockList.platform, platform), isNull(blockList.platform))),
  });
}

/** Records that a blocked address was not sent to, in the words the delivery list shows. */
export async function recordSuppressed(
  db: Db,
  where: { announcementId: string; channelId: string },
  reason: string | null,
): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'skipped', error: `Suppressed: ${reason ?? 'manual'}` })
    .where(and(eq(deliveryLog.announcementId, where.announcementId), eq(deliveryLog.channelId, where.channelId)));
}
