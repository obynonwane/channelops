import type { Db } from '../db/index.js';
import { canOperateSpace, canSeeSpace } from '../lib/space-access.js';
import { getReminderConfig } from '../repositories/reminders.js';

type Caller = { orgId: string; userId: string; orgRole: string | null | undefined };
type Reminder = NonNullable<Awaited<ReturnType<typeof getReminderConfig>>>;

export const REMINDER_NOT_FOUND = 'We could not find that reminder.';

export type ReminderAccess = { ok: true; reminder: Reminder } | { ok: false; status: 403 | 404; error: string };

/** A reminder the caller may read, or change when `change` is set. A reminder in a Space they cannot see is not found (ADR 0028). */
export async function reminderFor(db: Db, caller: Caller, id: string, change: boolean): Promise<ReminderAccess> {
  const reminder = await getReminderConfig(db, id, caller.orgId);
  if (!reminder || !(await canSeeSpace(db, caller, reminder.spaceId))) {
    return { ok: false, status: 404, error: REMINDER_NOT_FOUND };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, reminder.spaceId))) {
    return { ok: false, status: 403, error: 'You need to be an operator in this space to do this.' };
  }
  return { ok: true, reminder };
}
