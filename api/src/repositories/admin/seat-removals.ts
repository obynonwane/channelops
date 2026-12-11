import { and, eq, lte } from 'drizzle-orm';
import { seatRemovals } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import type { SeatRemoval } from '../seat-removals.js';

/** Staff and scheduled jobs only: removals that are due in every organisation. */
export async function listDueRemovalsAcrossOrgs(db: Db, now: Date): Promise<SeatRemoval[]> {
  return db
    .select()
    .from(seatRemovals)
    .where(and(eq(seatRemovals.status, 'pending'), lte(seatRemovals.takeEffectAt, now)));
}
