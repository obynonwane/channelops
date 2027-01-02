import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { announcements, deliveryLog, whatsappSessions, whatsappTemplates } from '../db/index.js';
import type { Db } from '../db/index.js';

type TemplateStatus = 'APPROVED' | 'REJECTED' | 'PAUSED' | 'PENDING';

/** Cross-organisation: Meta's webhook names only its own template id. `orgId` limits the change to one organisation's row. */
export async function updateTemplateStatusByMetaIdAcrossOrgs(
  db: Db,
  metaTemplateId: string,
  status: TemplateStatus,
  rejectionReason: string | undefined,
  orgId?: string,
) {
  await db
    .update(whatsappTemplates)
    .set({ status, ...(rejectionReason ? { rejectionReason } : {}), metaSyncedAt: new Date() })
    .where(
      and(eq(whatsappTemplates.templateId, metaTemplateId), orgId ? eq(whatsappTemplates.orgId, orgId) : undefined),
    );
}

export async function extendWhatsappSession(db: Db, channelId: string, sessionExpiresAt: Date) {
  await db
    .insert(whatsappSessions)
    .values({ channelId, sessionExpiresAt })
    .onConflictDoUpdate({
      target: whatsappSessions.channelId,
      set: { sessionExpiresAt, updatedAt: new Date() },
    });
}

export async function listTemplatesForConnection(db: Db, orgId: string, connectionId: string) {
  return db.query.whatsappTemplates.findMany({
    where: and(eq(whatsappTemplates.connectionId, connectionId), eq(whatsappTemplates.orgId, orgId)),
    orderBy: (t, { desc }) => [desc(t.createdAt)],
  });
}

export async function getTemplate(db: Db, orgId: string, connectionId: string, id: string) {
  return db.query.whatsappTemplates.findFirst({
    where: and(
      eq(whatsappTemplates.id, id),
      eq(whatsappTemplates.orgId, orgId),
      eq(whatsappTemplates.connectionId, connectionId),
    ),
  });
}

export async function createTemplate(db: Db, data: typeof whatsappTemplates.$inferInsert) {
  const [row] = await db.insert(whatsappTemplates).values(data).returning();
  return row;
}

export async function applyMetaTemplateStatus(
  db: Db,
  orgId: string,
  connectionId: string,
  update: { templateName: string; status: string; metaTemplateId: string },
) {
  const { templateName, status, metaTemplateId } = update;
  await db
    .update(whatsappTemplates)
    .set({ status, templateId: metaTemplateId, metaSyncedAt: new Date() })
    .where(
      and(
        eq(whatsappTemplates.orgId, orgId),
        eq(whatsappTemplates.connectionId, connectionId),
        eq(whatsappTemplates.templateName, templateName),
      ),
    );
}

export async function deleteTemplate(db: Db, orgId: string, id: string) {
  await db.delete(whatsappTemplates).where(and(eq(whatsappTemplates.id, id), eq(whatsappTemplates.orgId, orgId)));
}

export type DeliveryMark = { status: 'delivered' | 'read' | 'failed'; at: Date; reason?: string };

/**
 * Cross-organisation: Meta's status names only its own message id. Only the row with that id changes (and, with `orgId`, only if it is that organisation's), and a mark never
 * moves a delivery backward: a late "delivered" does not undo "read", and a failure does not undo a delivery.
 */
export async function markDeliveryByMessageIdAcrossOrgs(db: Db, messageId: string, mark: DeliveryMark, orgId?: string) {
  const ofOrg = orgId
    ? inArray(
        deliveryLog.announcementId,
        db.select({ id: announcements.id }).from(announcements).where(eq(announcements.orgId, orgId)),
      )
    : undefined;
  const byId = and(eq(deliveryLog.messageId, messageId), ofOrg);
  if (mark.status === 'delivered') {
    await db
      .update(deliveryLog)
      .set({ deliveredAt: sql`coalesce(${deliveryLog.deliveredAt}, ${mark.at.toISOString()}::timestamptz)` })
      .where(byId);
  } else if (mark.status === 'read') {
    await db
      .update(deliveryLog)
      .set({
        readAt: mark.at,
        deliveredAt: sql`coalesce(${deliveryLog.deliveredAt}, ${mark.at.toISOString()}::timestamptz)`,
      })
      .where(byId);
  } else {
    await db
      .update(deliveryLog)
      .set({ status: 'failed', error: mark.reason ?? 'WhatsApp could not deliver the message.' })
      .where(and(byId, inArray(deliveryLog.status, ['sent', 'waiting']), isNull(deliveryLog.deliveredAt)));
  }
}

/** A channel's deliveries that wait for the partner to reply, newest announcement first. */
export async function listWaitingDeliveries(db: Db, orgId: string, channelId: string) {
  return db
    .select({ announcementId: deliveryLog.announcementId })
    .from(deliveryLog)
    .innerJoin(announcements, eq(announcements.id, deliveryLog.announcementId))
    .where(and(eq(deliveryLog.channelId, channelId), eq(deliveryLog.status, 'waiting'), eq(announcements.orgId, orgId)))
    .orderBy(desc(announcements.createdAt))
    .limit(50);
}

export async function getNoticeTemplate(db: Db, orgId: string, connectionId: string, name: string) {
  return db.query.whatsappTemplates.findFirst({
    where: and(
      eq(whatsappTemplates.orgId, orgId),
      eq(whatsappTemplates.connectionId, connectionId),
      eq(whatsappTemplates.templateName, name),
    ),
  });
}
