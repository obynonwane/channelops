import { and, count, eq, isNull } from 'drizzle-orm';
import { users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function countActiveUsers(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.orgId, orgId), isNull(users.deactivatedAt)));
  return row?.n ?? 0;
}
