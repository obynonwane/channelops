import { eq } from 'drizzle-orm';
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
