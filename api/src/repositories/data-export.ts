import { eq } from 'drizzle-orm';
import { announcements, auditLog, channels, deliveryLog, partners, users } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Everything an organisation can download in its data export, loaded in parallel. Each query is scoped to `orgId`. */
export async function loadOrgExportData(db: Db, orgId: string) {
  const [announcementRows, deliveryRows, partnerRows, channelRows, auditRows] = await Promise.all([
    db
      .select({
        id: announcements.id,
        title: announcements.title,
        status: announcements.status,
        createdAt: announcements.createdAt,
        sendAt: announcements.sendAt,
        createdByEmail: users.email,
      })
      .from(announcements)
      .leftJoin(users, eq(announcements.createdBy, users.id))
      .where(eq(announcements.orgId, orgId)),
    db
      .select({
        announcementId: deliveryLog.announcementId,
        announcementTitle: announcements.title,
        channelName: channels.name,
        platform: channels.platform,
        status: deliveryLog.status,
        sentAt: deliveryLog.sentAt,
        error: deliveryLog.error,
      })
      .from(deliveryLog)
      .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
      .innerJoin(channels, eq(deliveryLog.channelId, channels.id))
      .where(eq(announcements.orgId, orgId)),
    db
      .select({ id: partners.id, name: partners.name, createdAt: partners.createdAt })
      .from(partners)
      .where(eq(partners.orgId, orgId)),
    db
      .select({
        id: channels.id,
        partnerName: partners.name,
        platform: channels.platform,
        name: channels.name,
        env: channels.env,
        createdAt: channels.createdAt,
      })
      .from(channels)
      .leftJoin(partners, eq(channels.partnerId, partners.id))
      .where(eq(channels.orgId, orgId)),
    db
      .select({
        action: auditLog.action,
        actorEmail: users.email,
        targetType: auditLog.targetType,
        targetId: auditLog.targetId,
        createdAt: auditLog.createdAt,
        ipAddress: auditLog.ipAddress,
      })
      .from(auditLog)
      .leftJoin(users, eq(auditLog.actorId, users.id))
      .where(eq(auditLog.orgId, orgId)),
  ]);
  return { announcementRows, deliveryRows, partnerRows, channelRows, auditRows };
}
