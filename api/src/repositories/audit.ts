import { eq, and, desc, gte, lte, ilike, or, sql } from 'drizzle-orm';
import { auditLog, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

export type AuditFilters = {
  spaceId?: string;
  from?: string;
  to?: string;
  search?: string;
  limit: number;
  offset: number;
  after?: PageCursor | undefined;
};

export async function listAuditEntries(db: Db, orgId: string, filters: AuditFilters) {
  const { spaceId, from, to, search, limit, offset, after } = filters;
  const conditions = [eq(auditLog.orgId, orgId)];
  if (spaceId) conditions.push(eq(auditLog.spaceId, spaceId));
  if (from) conditions.push(gte(auditLog.createdAt, new Date(from)));
  if (to) conditions.push(lte(auditLog.createdAt, new Date(to)));
  if (search) {
    conditions.push(
      or(
        ilike(auditLog.action, `%${escapeLike(search)}%`),
        ilike(auditLog.targetType, `%${escapeLike(search)}%`),
      ) as ReturnType<typeof eq>,
    );
  }

  if (after) {
    conditions.push(sql`(${auditLog.createdAt}, ${auditLog.id}) < (${after.v}::timestamptz, ${after.id}::uuid)`);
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
      sortKey: sql<string>`${auditLog.createdAt}::text`,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(and(...conditions))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit)
    .offset(after ? 0 : offset);
}
