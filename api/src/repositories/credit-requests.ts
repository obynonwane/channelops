import { and, count, desc, eq } from 'drizzle-orm';
import { creditRequests, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type CreditRequest = typeof creditRequests.$inferSelect;
export type CreditRequestWithName = CreditRequest & { requesterName: string | null };

export async function insertCreditRequest(
  db: Db,
  values: { orgId: string; requesterUserId: string; creditType: string; amount: number; note: string | null },
): Promise<CreditRequest> {
  const [created] = await db.insert(creditRequests).values(values).returning();
  if (!created) throw new Error('Credit request could not be saved');
  return created;
}

/** Newest first. Pass `requesterUserId` to see only one person's requests. */
export async function listCreditRequests(
  db: Db,
  scope: { orgId: string; requesterUserId?: string; limit: number },
): Promise<CreditRequestWithName[]> {
  const rows = await db
    .select({ request: creditRequests, requesterName: users.name })
    .from(creditRequests)
    .leftJoin(users, eq(users.id, creditRequests.requesterUserId))
    .where(
      and(
        eq(creditRequests.orgId, scope.orgId),
        scope.requesterUserId ? eq(creditRequests.requesterUserId, scope.requesterUserId) : undefined,
      ),
    )
    .orderBy(desc(creditRequests.createdAt))
    .limit(scope.limit);
  return rows.map((r) => ({ ...r.request, requesterName: r.requesterName }));
}

export async function countPendingRequests(
  db: Db,
  scope: { orgId: string; requesterUserId?: string },
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(creditRequests)
    .where(
      and(
        eq(creditRequests.orgId, scope.orgId),
        eq(creditRequests.status, 'pending'),
        scope.requesterUserId ? eq(creditRequests.requesterUserId, scope.requesterUserId) : undefined,
      ),
    );
  return row?.n ?? 0;
}

/** Finds the request in this organisation and holds its row until the transaction ends, so it cannot be decided twice. */
export async function lockCreditRequest(tx: Tx, orgId: string, id: string): Promise<CreditRequest | undefined> {
  const [found] = await tx
    .select()
    .from(creditRequests)
    .where(and(eq(creditRequests.id, id), eq(creditRequests.orgId, orgId)))
    .for('update')
    .limit(1);
  return found;
}

export async function markCreditRequestDecided(
  tx: Tx,
  scope: { orgId: string; id: string },
  decision: { status: 'approved' | 'declined'; approvedAmount: number | null; decidedBy: string },
): Promise<void> {
  await tx
    .update(creditRequests)
    .set({ ...decision, decidedAt: new Date() })
    .where(and(eq(creditRequests.id, scope.id), eq(creditRequests.orgId, scope.orgId)));
}

export async function hasPendingRequest(
  db: Db,
  scope: { orgId: string; userId: string; type: string },
): Promise<boolean> {
  const [row] = await db
    .select({ id: creditRequests.id })
    .from(creditRequests)
    .where(
      and(
        eq(creditRequests.orgId, scope.orgId),
        eq(creditRequests.requesterUserId, scope.userId),
        eq(creditRequests.creditType, scope.type),
        eq(creditRequests.status, 'pending'),
      ),
    )
    .limit(1);
  return row !== undefined;
}
