import type { Db } from '../db/index.js';
import { reminderQueue } from '../queues.js';
import { canOperateSpace } from '../lib/space-access.js';
import {
  getReminderConfig,
  listReminderTargets,
  replaceReminderTargets,
  updateReminderConfig,
  type ReminderPatch,
} from '../repositories/reminders.js';
import { readOnlyMessage } from './can-send.js';
import { prepareReminderTargets } from './reminder-recipients.js';

export type ReminderEdit = {
  title?: string | undefined;
  message?: string | undefined;
  intervalHours?: number | undefined;
  deadlineAt?: string | null | undefined;
  maxSends?: number | undefined;
  timeZone?: string | undefined;
  attachmentUrls?: string[] | undefined;
  channelIds?: string[] | undefined;
  audienceIds?: string[] | undefined;
};

type Caller = { orgId: string; userId: string; orgRole: string | null | undefined };

export type ReminderEditResult =
  | {
      ok: true;
      reminder: NonNullable<Awaited<ReturnType<typeof updateReminderConfig>>>;
      targets: unknown[];
      changed: string[];
    }
  | { ok: false; status: 400 | 402 | 403 | 404 | 409; error: string };

const fail = (status: 400 | 402 | 403 | 404 | 409, error: string) => ({ ok: false as const, status, error });

function patchOf(edit: ReminderEdit): ReminderPatch {
  const patch: ReminderPatch = {};
  if (edit.title !== undefined) patch.title = edit.title;
  if (edit.message !== undefined) patch.message = edit.message;
  if (edit.intervalHours !== undefined) patch.intervalHours = edit.intervalHours;
  if (edit.deadlineAt !== undefined) patch.deadlineAt = edit.deadlineAt === null ? null : new Date(edit.deadlineAt);
  if (edit.maxSends !== undefined) patch.maxSends = edit.maxSends;
  if (edit.timeZone !== undefined) patch.timeZone = edit.timeZone;
  if (edit.attachmentUrls !== undefined) patch.attachmentUrls = edit.attachmentUrls;
  return patch;
}

/** Replaces the repeating job so a reminder never has two schedules; a paused reminder gets its job back on resume. */
export async function rescheduleReminder(id: string, oldHours: number, newHours: number, active: boolean) {
  await reminderQueue.removeRepeatable(`reminder:${id}`, { every: oldHours * 3600000 }, `reminder:${id}`);
  if (!active) return;
  await reminderQueue.add(
    `reminder:${id}`,
    { reminderId: id },
    { repeat: { every: newHours * 3600000 }, jobId: `reminder:${id}` },
  );
}

type Existing = NonNullable<Awaited<ReturnType<typeof getReminderConfig>>>;

async function refusal(db: Db, caller: Caller, reminder: Existing) {
  if (!(await canOperateSpace(db, caller.userId, caller.orgRole, reminder.spaceId))) {
    return fail(403, 'You need to be an operator in this space to do this.');
  }
  if (reminder.status === 'ended') return fail(409, 'This reminder has ended and cannot be changed.');
  const blocked = await readOnlyMessage(db, caller.orgId);
  return blocked ? fail(402, blocked) : null;
}

/** The channels now chosen, or null when the recipients are not being changed. */
async function chosenChannels(db: Db, orgId: string, reminder: Existing, edit: ReminderEdit) {
  if (edit.channelIds === undefined && edit.audienceIds === undefined) return null;
  return prepareReminderTargets(db, orgId, {
    spaceId: reminder.spaceId,
    announcementId: reminder.announcementId ?? undefined,
    audienceIds: edit.audienceIds,
    channelIds: edit.channelIds,
  });
}

/** Changes an active or paused reminder. A change applies from the next round; nothing is sent here. */
export async function editReminder(
  db: Db,
  caller: Caller,
  id: string,
  edit: ReminderEdit,
): Promise<ReminderEditResult> {
  const reminder = await getReminderConfig(db, id, caller.orgId);
  if (!reminder) return fail(404, 'We could not find that reminder.');
  const refused = await refusal(db, caller, reminder);
  if (refused) return refused;

  const recipients = await chosenChannels(db, caller.orgId, reminder, edit);
  if (recipients && !recipients.ok) return fail(recipients.status, recipients.error);

  const patch = patchOf(edit);
  const updated = await updateReminderConfig(db, id, caller.orgId, patch);
  if (!updated) return fail(404, 'We could not find that reminder.');
  if (recipients) await replaceReminderTargets(db, caller.orgId, id, recipients.channelIds);
  if (patch.intervalHours !== undefined && patch.intervalHours !== reminder.intervalHours) {
    await rescheduleReminder(id, reminder.intervalHours, patch.intervalHours, reminder.status === 'active');
  }
  const changed = [...Object.keys(patch), ...(recipients ? ['recipients'] : [])];
  return { ok: true, reminder: updated, targets: await listReminderTargets(db, id), changed };
}
