import { and, eq } from 'drizzle-orm';
import { partners } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Returns whether the partner exists in the organisation. */
export async function setPartnerLanguage(
  db: Db,
  orgId: string,
  partnerId: string,
  preferredLanguage: string,
): Promise<boolean> {
  const [updated] = await db
    .update(partners)
    .set({ preferredLanguage })
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)))
    .returning({ id: partners.id });
  return !!updated;
}
