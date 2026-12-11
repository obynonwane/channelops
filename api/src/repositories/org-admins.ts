import { and, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { notificationPreferences, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export type AdminRecipient = { id: string; email: string; name: string | null; emailOn: string[] | null };

/** Org Owners and Org Admins with an email address. `emailOn` is null for an admin who never saved notification preferences. */
export async function listAdminRecipients(db: Db, orgId: string): Promise<AdminRecipient[]> {
  const admins = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        or(eq(users.orgRole, 'org_owner'), eq(users.orgRole, 'org_admin')),
        isNotNull(users.email),
        isNull(users.deactivatedAt),
      ),
    );
  if (admins.length === 0) return [];
  const saved = await db
    .select({ userId: notificationPreferences.userId, emailOn: notificationPreferences.emailOn })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.orgId, orgId),
        inArray(
          notificationPreferences.userId,
          admins.map((a) => a.id),
        ),
      ),
    );
  const byUser = new Map(saved.map((p) => [p.userId, p.emailOn]));
  return admins.map((a) => ({ id: a.id, email: a.email ?? '', name: a.name, emailOn: byUser.get(a.id) ?? null }));
}
