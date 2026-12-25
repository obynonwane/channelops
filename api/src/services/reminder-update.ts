import type { Db } from '../db/index.js';
import { FOREIGN_ATTACHMENT_MESSAGE, hasForeignAttachment } from '../lib/object-storage.js';
import { addReminderJob, removeReminderJob } from './reminder-schedule.js';
import { canOperateSpace, canSeeSpace } from '../lib/space-access.js';
import {
  getReminderConfig,
  listReminderTargets,
  replaceReminderTargets,
  restartStoppedTargets,
  updateReminderConfig,
  type ReminderPatch,
} from '../repositories/reminders.js';
import { readOnlyMessage } from './can-send.js';
import { REMINDER_NOT_FOUND } from './reminder-access.js';
import { prepareReminderTargets } from './reminder-recipients.js';
import { checkViaChoice, viaRefusalFor } from './via-connections.js';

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
  viaConnections?: Record<string, string> | undefined;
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

export const ENDED_MESSAGE = 'This reminder has ended and cannot be changed.';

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
  if (edit.viaConnections !== undefined) patch.viaConnections = edit.viaConnections;
  return patch;
}

/** Moves the repeating job to the new interval. Adding is a no-op when the job exists, so a retry heals a lost job. */
export async function rescheduleReminder(id: string, oldHours: number, newHours: number, active: boolean) {
  if (oldHours !== newHours) await removeReminderJob(id, oldHours);
  if (active) await addReminderJob(id, newHours);
}

type Existing = NonNullable<Awaited<ReturnType<typeof getReminderConfig>>>;

async function refusal(db: Db, caller: Caller, reminder: Existing) {
  if (!(await canSeeSpace(db, caller, reminder.spaceId))) return fail(404, REMINDER_NOT_FOUND);
  if (!(await canOperateSpace(db, caller.userId, caller.orgRole, reminder.spaceId))) {
    return fail(403, 'You need to be an operator in this space to do this.');
  }
  if (reminder.status === 'ended') return fail(409, ENDED_MESSAGE);
  const blocked = await readOnlyMessage(db, caller.orgId);
  return blocked ? fail(402, blocked) : null;
}

async function editRefusal(db: Db, caller: Caller, reminder: Existing, edit: ReminderEdit) {
  const refused = await refusal(db, caller, reminder);
  if (refused) return refused;
  return hasForeignAttachment(edit.attachmentUrls, caller.orgId, reminder.attachmentUrls)
    ? fail(400, FOREIGN_ATTACHMENT_MESSAGE)
    : null;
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

function envOf(recipients: Awaited<ReturnType<typeof chosenChannels>>) {
  return recipients?.ok ? { env: recipients.env } : {};
}

/** A bot or app change, or new recipients, must still be in each group (ADR 0033). */
async function unfitBots(
  db: Db,
  orgId: string,
  reminder: Existing,
  edit: ReminderEdit,
  recipients: Awaited<ReturnType<typeof chosenChannels>>,
) {
  const chosen = recipients?.ok ? recipients.channelIds : null;
  if (edit.viaConnections === undefined && chosen === null) return null;
  const wrong = await checkViaChoice(db, orgId, edit.viaConnections);
  if (wrong) return wrong;
  const ids = chosen ?? (await listReminderTargets(db, reminder.id)).map((t) => t.channelId);
  return viaRefusalFor(db, orgId, ids, edit.viaConnections ?? reminder.viaConnections);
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
  const refused = await editRefusal(db, caller, reminder, edit);
  if (refused) return refused;

  const recipients = await chosenChannels(db, caller.orgId, reminder, edit);
  if (recipients && !recipients.ok) return fail(recipients.status, recipients.error);

  const unfit = await unfitBots(db, caller.orgId, reminder, edit, recipients);
  if (unfit) return fail(400, unfit);

  const patch = patchOf(edit);
  const updated = await db.transaction(async (tx) => {
    const row = await updateReminderConfig(tx, id, caller.orgId, { ...patch, ...envOf(recipients) });
    if (!row) return undefined;
    if (recipients) await replaceReminderTargets(tx, caller.orgId, id, recipients.channelIds);
    if (patch.maxSends !== undefined || patch.deadlineAt !== undefined || recipients) {
      await restartStoppedTargets(tx, caller.orgId, row, recipients?.channelIds);
    }
    return row;
  });
  if (!updated) return fail(404, 'We could not find that reminder.');
  if (patch.intervalHours !== undefined || reminder.status === 'active') {
    await rescheduleReminder(id, reminder.intervalHours, updated.intervalHours, reminder.status === 'active');
  }
  const changed = [...Object.keys(patch), ...(recipients ? ['recipients'] : [])];
  return { ok: true, reminder: updated, targets: await listReminderTargets(db, id), changed };
}
