import { Hono } from 'hono';
import { eq, and, desc, gte, lte, ilike, or } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog, users } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const auditRoute = new Hono<HonoEnv>();

auditRoute.use(orgContext);

auditRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const {
    from,
    to,
    search,
    limit: limitStr,
    offset: offsetStr,
    spaceId,
  } = c.req.query() as {
    from?: string;
    to?: string;
    search?: string;
    limit?: string;
    offset?: string;
    spaceId?: string;
  };

  const limit = Math.min(Number(limitStr ?? 50), 200);
  const offset = Number(offsetStr ?? 0);

  const conditions = [eq(auditLog.orgId, orgId)];
  if (spaceId) conditions.push(eq(auditLog.spaceId, spaceId));
  if (from) conditions.push(gte(auditLog.createdAt, new Date(from)));
  if (to) conditions.push(lte(auditLog.createdAt, new Date(to)));
  if (search) {
    conditions.push(
      or(ilike(auditLog.action, `%${search}%`), ilike(auditLog.targetType, `%${search}%`)) as ReturnType<typeof eq>,
    );
  }

  const rows = await db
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

  return c.json({ entries: rows, limit, offset });
});
