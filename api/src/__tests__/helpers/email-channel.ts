import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../../database.js';
import { blockList, channels, emailBounces, platformConnections } from '../../db/index.js';
import type { TestOrg } from './test-org.js';

/** An email channel for a fresh, unique address in the organisation; returns the address. */
export async function addEmailChannel(org: TestOrg): Promise<string> {
  const db = getDb();
  const address = `p-${randomUUID().slice(0, 8)}@events.example`;
  const [connection] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'email', name: 'email', meta: {} })
    .returning();
  await db.insert(channels).values({
    orgId: org.orgId,
    platformConnectionId: connection!.id,
    platform: 'email',
    externalId: address,
    name: address,
  });
  return address;
}

export async function clearEmailEvents(org: TestOrg): Promise<void> {
  const db = getDb();
  await db.delete(emailBounces).where(eq(emailBounces.orgId, org.orgId));
  await db.delete(blockList).where(eq(blockList.orgId, org.orgId));
}
