import { and, asc, eq, gt, like } from 'drizzle-orm';
import { channels, createDb, deliveryLog } from '../db/index.js';
import { LINKED_HOLD_NOTE } from '../lib/whatsapp-linked/job.js';
import { processChannelDispatch } from './channel-dispatch.js';

type Db = ReturnType<typeof createDb>;

const BATCH = 100;

/** A phone was linked again: every message held for that number is handed to the dispatcher once more. */
export async function releaseHeldForConnection(db: Db, connectionId: string): Promise<number> {
  let after: string | null = null;
  let released = 0;
  for (;;) {
    const rows: Array<{ id: string; announcementId: string; channelId: string; env: string }> = await db
      .select({
        id: deliveryLog.id,
        announcementId: deliveryLog.announcementId,
        channelId: deliveryLog.channelId,
        env: channels.env,
      })
      .from(deliveryLog)
      .innerJoin(channels, eq(channels.id, deliveryLog.channelId))
      .where(
        and(
          eq(deliveryLog.status, 'held'),
          like(deliveryLog.error, `${LINKED_HOLD_NOTE}%`),
          eq(channels.platformConnectionId, connectionId),
          after ? gt(deliveryLog.id, after) : undefined,
        ),
      )
      .orderBy(asc(deliveryLog.id))
      .limit(BATCH);
    for (const row of rows) {
      const ok = await processChannelDispatch({
        announcementId: row.announcementId,
        channelId: row.channelId,
        env: row.env,
      }).then(
        () => true,
        (err) => {
          console.error('[whatsapp-linked] could not release a held message:', err);
          return false;
        },
      );
      if (ok) released++;
    }
    if (rows.length < BATCH) return released;
    after = rows[rows.length - 1]!.id;
  }
}
