import { eq, and } from 'drizzle-orm';
import { pushSubscriptions } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewPushSubscription = {
  orgId: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
};

export async function upsertPushSubscription(db: Db, data: NewPushSubscription) {
  await db
    .insert(pushSubscriptions)
    .values(data)
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { p256dh: data.p256dh, auth: data.auth, userAgent: data.userAgent },
    });
}

export async function deletePushSubscription(db: Db, orgId: string, userId: string, endpoint: string) {
  await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.endpoint, endpoint),
        eq(pushSubscriptions.userId, userId),
        eq(pushSubscriptions.orgId, orgId),
      ),
    );
}
