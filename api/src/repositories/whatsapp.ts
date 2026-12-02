import { and, eq } from 'drizzle-orm';
import { whatsappSessions, whatsappTemplates } from '../db/index.js';
import type { Db } from '../db/index.js';

type TemplateStatus = 'APPROVED' | 'REJECTED' | 'PAUSED' | 'PENDING';

/** Cross-organisation: Meta's webhook names only its own template id, so the match is on that id alone. */
export async function updateTemplateStatusByMetaIdAcrossOrgs(
  db: Db,
  metaTemplateId: string,
  status: TemplateStatus,
  rejectionReason: string | undefined,
) {
  await db
    .update(whatsappTemplates)
    .set({ status, ...(rejectionReason ? { rejectionReason } : {}), metaSyncedAt: new Date() })
    .where(eq(whatsappTemplates.templateId, metaTemplateId));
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
