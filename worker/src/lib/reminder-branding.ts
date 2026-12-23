import { eq } from 'drizzle-orm';
import { orgs, type createDb } from '../db/index.js';

type Org = { name: string; displayName: string | null; logoUrl: string | null };

/**
 * The name and logo a reminder is sent under. The organisation is read once per run, and only when a send needs it. A
 * failed read sends without a name: the reminder matters more than its sender name. A channel shared between
 * organisations falls back to the organisation name, as announcements do.
 */
export function reminderBranding(db: ReturnType<typeof createDb>, orgId: string) {
  let org: Org | null | undefined;
  const load = async (): Promise<Org | null> => {
    if (org !== undefined) return org;
    try {
      org =
        (await db.query.orgs.findFirst({
          where: eq(orgs.id, orgId),
          columns: { name: true, displayName: true, logoUrl: true },
        })) ?? null;
    } catch (err) {
      console.error(`[reminders] could not read organisation ${orgId}, sending without its name:`, err);
      org = null;
    }
    return org;
  };
  return async (shared: boolean) => {
    const o = await load();
    return { displayName: o?.displayName || (shared ? o?.name : null) || null, logoUrl: o?.logoUrl ?? null };
  };
}
