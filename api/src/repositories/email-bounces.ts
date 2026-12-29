import { and, count, eq, gte, sql } from 'drizzle-orm';
import { emailBounces } from '../db/index.js';
import type { DbOrTx } from '../db/index.js';

type Bounce = {
  orgId: string;
  channelId?: string;
  email: string;
  bounceType: 'hard' | 'soft' | 'complaint';
  bounceCode?: string;
  eventId?: string;
  fromDomain?: string;
};

/** Records one event. False when the same event id was recorded before for this organisation, so it is not applied twice. */
export async function recordEmailBounce(db: DbOrTx, data: Bounce): Promise<boolean> {
  const rows = await db
    .insert(emailBounces)
    .values({
      orgId: data.orgId,
      ...(data.channelId && { channelId: data.channelId }),
      email: data.email.toLowerCase(),
      bounceType: data.bounceType,
      ...(data.bounceCode && { bounceCode: data.bounceCode }),
      ...(data.eventId && { eventId: data.eventId }),
      ...(data.fromDomain && { fromDomain: data.fromDomain }),
      attemptCount: 1,
    })
    .onConflictDoNothing()
    .returning({ id: emailBounces.id });
  return rows.length > 0;
}

/** Soft bounces to one address since the given time. */
export async function countSoftBounces(db: DbOrTx, orgId: string, email: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(emailBounces)
    .where(
      and(
        eq(emailBounces.orgId, orgId),
        eq(emailBounces.bounceType, 'soft'),
        sql`lower(${emailBounces.email}) = ${email.toLowerCase()}`,
        gte(emailBounces.createdAt, since),
      ),
    );
  return row?.n ?? 0;
}
