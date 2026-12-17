import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { smsRegistrations } from '../db/index.js';
import type { Db } from '../db/index.js';

export type BrandRegistration = {
  brandSid: string | null;
  legalName: string;
  ein: string;
  brandType: string;
  vertical: string;
  websiteUrl: string;
};

export type CampaignRegistration = {
  campaignSid: string | null;
  useCase: string;
  description: string;
  sampleMessage1: string;
  sampleMessage2: string;
};

export async function getSmsRegistration(db: Db, orgId: string) {
  const [registration] = await db.select().from(smsRegistrations).where(eq(smsRegistrations.orgId, orgId)).limit(1);
  return registration;
}

/** Saves the submitted brand registration (creating the row, or replacing an earlier submission) as pending. */
export async function saveBrandRegistration(db: Db, orgId: string, data: BrandRegistration, now: Date) {
  const fields = { ...data, brandStatus: 'pending', brandSubmittedAt: now, updatedAt: now };
  await db
    .insert(smsRegistrations)
    .values({ orgId, ...fields })
    .onConflictDoUpdate({ target: smsRegistrations.orgId, set: fields });
}

export async function saveBrandStatus(db: Db, orgId: string, brandStatus: string, brandFailureReason: string | null) {
  await db
    .update(smsRegistrations)
    .set({ brandStatus, brandFailureReason, lastCheckedAt: new Date(), updatedAt: new Date() })
    .where(eq(smsRegistrations.orgId, orgId));
}

export async function saveCampaignRegistration(db: Db, orgId: string, data: CampaignRegistration, now: Date) {
  await db
    .update(smsRegistrations)
    .set({ ...data, campaignStatus: 'pending', campaignSubmittedAt: now, updatedAt: now })
    .where(eq(smsRegistrations.orgId, orgId));
}

export async function saveCampaignStatus(
  db: Db,
  orgId: string,
  campaignStatus: string,
  campaignFailureReason: string | null,
) {
  await db
    .update(smsRegistrations)
    .set({ campaignStatus, campaignFailureReason, lastCheckedAt: new Date(), updatedAt: new Date() })
    .where(eq(smsRegistrations.orgId, orgId));
}

/** Rows whose EIN is still stored as plain text (XX-XXXXXXX). */
export async function listPlainTextEins(db: Db) {
  return db
    .select({ id: smsRegistrations.id, ein: smsRegistrations.ein })
    .from(smsRegistrations)
    .where(and(isNotNull(smsRegistrations.ein), sql`${smsRegistrations.ein} ~ '^[0-9]{2}-[0-9]{7}$'`));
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
