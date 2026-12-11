import { eq } from 'drizzle-orm';
import { orgs } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getOrgPlan(db: Db, orgId: string): Promise<string> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true },
  });
  return org?.plan ?? 'trial';
}
