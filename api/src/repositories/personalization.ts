import { and, asc, eq, sql } from 'drizzle-orm';
import { designatedContacts, partnerCustomFields, partnerFieldDefinitions, partnerSegments } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';

// Field definitions and segments belong to a space; custom field values and designated contacts belong to a partner.
// None has an organisation column of its own: callers check the space or partner against the organisation first.

export type SegmentRule = { field: string; op: string; value?: string | undefined };
export type ContactValues = {
  name: string;
  email?: string | undefined;
  phone?: string | undefined;
  platform?: 'slack' | 'telegram' | 'whatsapp' | 'email' | 'sms' | 'teams' | 'discord' | undefined;
  platformId?: string | undefined;
  isPrimary: boolean;
};

export async function listFieldDefinitions(db: Db, spaceId: string) {
  return db.query.partnerFieldDefinitions.findMany({
    where: eq(partnerFieldDefinitions.spaceId, spaceId),
    orderBy: (t, { asc }) => [asc(t.label)],
  });
}

export async function createFieldDefinition(
  db: Db,
  data: {
    spaceId: string;
    slug: string;
    label: string;
    fieldType: 'text' | 'number' | 'date' | 'boolean';
    required: boolean;
  },
) {
  const [def] = await db.insert(partnerFieldDefinitions).values(data).returning();
  return def;
}

export async function getFieldDefinition(db: Db, spaceId: string, id: string) {
  return db.query.partnerFieldDefinitions.findFirst({
    where: and(eq(partnerFieldDefinitions.id, id), eq(partnerFieldDefinitions.spaceId, spaceId)),
  });
}

export async function updateFieldDefinition(
  db: Db,
  spaceId: string,
  id: string,
  data: { label: string; required: boolean },
) {
  const [updated] = await db
    .update(partnerFieldDefinitions)
    .set(data)
    .where(and(eq(partnerFieldDefinitions.id, id), eq(partnerFieldDefinitions.spaceId, spaceId)))
    .returning();
  return updated;
}

export async function deleteFieldDefinition(db: Db, spaceId: string, id: string) {
  await db
    .delete(partnerFieldDefinitions)
    .where(and(eq(partnerFieldDefinitions.id, id), eq(partnerFieldDefinitions.spaceId, spaceId)));
}

export async function listPartnerCustomFields(db: Db, partnerId: string) {
  return db
    .select({
      id: partnerCustomFields.id,
      fieldDefId: partnerCustomFields.fieldDefId,
      value: partnerCustomFields.value,
      updatedAt: partnerCustomFields.updatedAt,
      slug: partnerFieldDefinitions.slug,
      label: partnerFieldDefinitions.label,
      fieldType: partnerFieldDefinitions.fieldType,
      required: partnerFieldDefinitions.required,
    })
    .from(partnerCustomFields)
    .innerJoin(partnerFieldDefinitions, eq(partnerCustomFields.fieldDefId, partnerFieldDefinitions.id))
    .where(eq(partnerCustomFields.partnerId, partnerId));
}

export async function upsertPartnerCustomField(db: Db, partnerId: string, fieldDefId: string, value: string | null) {
  const [upserted] = await db
    .insert(partnerCustomFields)
    .values({ partnerId, fieldDefId, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [partnerCustomFields.partnerId, partnerCustomFields.fieldDefId],
      set: { value, updatedAt: new Date() },
    })
    .returning();
  return upserted;
}

/** One keyset page of a space's segments in name order; the total on the first page only. */
export async function listSegmentsPage(
  db: Db,
  spaceId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const sortName = sql<string>`lower(${partnerSegments.name})`;
  const after = page.after
    ? sql`(${sortName}, ${partnerSegments.id}) > (${page.after.v}, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ segment: partnerSegments, sortKey: sortName })
      .from(partnerSegments)
      .where(and(eq(partnerSegments.spaceId, spaceId), after))
      .orderBy(asc(sortName), asc(partnerSegments.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(partnerSegments)
          .where(eq(partnerSegments.spaceId, spaceId)),
  ]);
  return { rows: rows.map(({ segment, sortKey }) => ({ ...segment, sortKey })), total: totals?.[0]?.n };
}

export async function getSegment(db: Db, spaceId: string, id: string) {
  return db.query.partnerSegments.findFirst({
    where: and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)),
  });
}

export async function createSegment(db: Db, data: { spaceId: string; name: string; rules: SegmentRule[] }) {
  const [segment] = await db.insert(partnerSegments).values(data).returning();
  return segment;
}

export async function updateSegment(db: Db, spaceId: string, id: string, data: { name: string; rules: SegmentRule[] }) {
  const [updated] = await db
    .update(partnerSegments)
    .set(data)
    .where(and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)))
    .returning();
  return updated;
}

export async function deleteSegment(db: Db, spaceId: string, id: string) {
  await db.delete(partnerSegments).where(and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)));
}

export async function listDesignatedContacts(db: Db, partnerId: string) {
  return db.query.designatedContacts.findMany({
    where: eq(designatedContacts.partnerId, partnerId),
    orderBy: (t, { desc, asc }) => [desc(t.isPrimary), asc(t.name)],
  });
}

export async function getDesignatedContact(db: Db, partnerId: string, id: string) {
  return db.query.designatedContacts.findFirst({
    where: and(eq(designatedContacts.id, id), eq(designatedContacts.partnerId, partnerId)),
  });
}

/** Makes room for a new primary contact: none of the partner's contacts is primary afterwards. */
export async function clearPrimaryContact(db: Db, partnerId: string) {
  await db.update(designatedContacts).set({ isPrimary: false }).where(eq(designatedContacts.partnerId, partnerId));
}

const contactFields = (data: ContactValues) => ({
  ...(data.email !== undefined && { email: data.email }),
  ...(data.phone !== undefined && { phone: data.phone }),
  ...(data.platform !== undefined && { platform: data.platform }),
  ...(data.platformId !== undefined && { platformId: data.platformId }),
  isPrimary: data.isPrimary,
});

export async function createDesignatedContact(db: Db, partnerId: string, data: ContactValues) {
  const [contact] = await db
    .insert(designatedContacts)
    .values({ partnerId, name: data.name, ...contactFields(data) })
    .returning();
  return contact;
}

export async function updateDesignatedContact(db: Db, partnerId: string, id: string, data: ContactValues) {
  const [updated] = await db
    .update(designatedContacts)
    .set({ name: data.name, ...contactFields(data) })
    .where(and(eq(designatedContacts.id, id), eq(designatedContacts.partnerId, partnerId)))
    .returning();
  return updated;
}

export async function deleteDesignatedContact(db: Db, partnerId: string, id: string) {
  await db
    .delete(designatedContacts)
    .where(and(eq(designatedContacts.id, id), eq(designatedContacts.partnerId, partnerId)));
}
