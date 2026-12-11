import { and, eq } from 'drizzle-orm';
import { announcements, channels, createDb, deliveryLog } from '../db/index.js';
import { HELD_FOR_DAYS } from '../lib/held-sends.js';
import { processChannelDispatch } from './channel-dispatch.js';

type Db = ReturnType<typeof createDb>;

const BATCH = 200;

/** Tries every held send again. A send still short of credits stays held; one held for over a week is given up on. */
export async function processHeldSends(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const held = await db
    .select({
      announcementId: deliveryLog.announcementId,
      channelId: deliveryLog.channelId,
      env: channels.env,
      sendAt: announcements.sendAt,
    })
    .from(deliveryLog)
    .innerJoin(announcements, eq(announcements.id, deliveryLog.announcementId))
    .innerJoin(channels, eq(channels.id, deliveryLog.channelId))
    .where(eq(deliveryLog.status, 'held'))
    .limit(BATCH);
  const cutoff = Date.now() - HELD_FOR_DAYS * 24 * 3600 * 1000;
  for (const row of held) {
    if (row.sendAt && row.sendAt.getTime() < cutoff) {
      await giveUp(db, row);
      continue;
    }
    await processChannelDispatch({ announcementId: row.announcementId, channelId: row.channelId, env: row.env }).catch(
      (err) => console.error('[held-sends] could not send a held message:', err),
    );
  }
}

async function giveUp(db: Db, row: { announcementId: string; channelId: string }): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error: `Not sent: the payer stayed short of credits for ${HELD_FOR_DAYS} days.` })
    .where(and(eq(deliveryLog.announcementId, row.announcementId), eq(deliveryLog.channelId, row.channelId)));
}
