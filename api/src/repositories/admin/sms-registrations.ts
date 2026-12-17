import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { smsRegistrations } from '../../db/index.js';
import type { Db } from '../../db/index.js';

/** Across organisations unless `orgId` is given: rows whose EIN is still stored as plain text (XX-XXXXXXX). */
export async function listPlainTextEins(db: Db, orgId?: string) {
  return db
    .select({ id: smsRegistrations.id, ein: smsRegistrations.ein })
    .from(smsRegistrations)
    .where(
      and(
        isNotNull(smsRegistrations.ein),
        sql`${smsRegistrations.ein} ~ '^[0-9]{2}-[0-9]{7}$'`,
        orgId ? eq(smsRegistrations.orgId, orgId) : undefined,
      ),
    );
}

/** Replaces the plain text only while it is still the stored value, so a newer save is never overwritten. */
export async function replacePlainTextEin(db: Db, id: string, plain: string, encrypted: string) {
  const updated = await db
    .update(smsRegistrations)
    .set({ ein: encrypted })
    .where(and(eq(smsRegistrations.id, id), eq(smsRegistrations.ein, plain)))
    .returning({ id: smsRegistrations.id });
  return updated.length > 0;
}
