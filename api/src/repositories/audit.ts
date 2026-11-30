import { eq, and, desc, gte, lte, ilike, or } from 'drizzle-orm';
import { auditLog, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export type AuditFilters = {
  spaceId?: string;
  from?: string;
  to?: string;
  search?: string;
  limit: number;
  offset: number;
};

export async function listAuditEntries(db: Db, orgId: string, filters: AuditFilters) {
  const { spaceId, from, to, search, limit, offset } = filters;
  const conditions = [eq(auditLog.orgId, orgId)];
  if (spaceId) conditions.push(eq(auditLog.spaceId, spaceId));
  if (from) conditions.push(gte(auditLog.createdAt, new Date(from)));
  if (to) conditions.push(lte(auditLog.createdAt, new Date(to)));
  if (search) {
    conditions.push(
      or(ilike(auditLog.action, `%${search}%`), ilike(auditLog.targetType, `%${search}%`)) as ReturnType<typeof eq>,
    );
  }

  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      metadata: auditLog.metadata,
      createdAt: auditLog.createdAt,
      actorId: auditLog.actorId,
      spaceId: auditLog.spaceId,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(and(...conditions))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
    .offset(offset);
}
