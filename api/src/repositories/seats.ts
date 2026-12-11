import { and, count, eq, isNull } from 'drizzle-orm';
import { users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export async function countActiveUsers(db: Db | Tx, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.orgId, orgId), isNull(users.deactivatedAt)));
  return row?.n ?? 0;
}

/** True when the user belongs to the organisation and has not been deactivated. */
export async function isActiveMember(db: Db | Tx, orgId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId), isNull(users.deactivatedAt)))
    .limit(1);
  return row !== undefined;
}
