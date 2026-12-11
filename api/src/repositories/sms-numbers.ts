import { and, eq } from 'drizzle-orm';
import { smsNumbers } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getActiveSmsNumber(db: Db, orgId: string) {
  const [number] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);
  return number;
}

export async function activateSmsNumber(
  db: Db,
  orgId: string,
  data: { twilioNumberSid: string; phoneNumber: string; expiresAt: Date },
) {
  await db.insert(smsNumbers).values({
    orgId,
    twilioNumberSid: data.twilioNumberSid,
    phoneNumber: data.phoneNumber,
    status: 'active',
    expiresAt: data.expiresAt,
  });
}

export async function renewSmsNumber(db: Db, orgId: string, data: { numberId: string; newExpiresAt: Date; now: Date }) {
  await db
    .update(smsNumbers)
    .set({ expiresAt: data.newExpiresAt, updatedAt: data.now })
    .where(and(eq(smsNumbers.id, data.numberId), eq(smsNumbers.orgId, orgId)));
}

export async function releaseSmsNumber(db: Db, orgId: string, numberId: string, now: Date) {
  await db
    .update(smsNumbers)
    .set({ status: 'released', releasedAt: now, updatedAt: now })
    .where(and(eq(smsNumbers.id, numberId), eq(smsNumbers.orgId, orgId)));
}
