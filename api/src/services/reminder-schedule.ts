import { reminderQueue } from '../queues.js';

const jobName = (id: string) => `reminder:${id}`;

/** BullMQ removes a repeatable added with a job id only when that id is passed again, so every removal goes through here. */
export function removeReminderJob(id: string, intervalHours: number) {
  return reminderQueue.removeRepeatable(jobName(id), { every: intervalHours * 3600000 }, jobName(id));
}

export function addReminderJob(id: string, intervalHours: number) {
  return reminderQueue.add(
    jobName(id),
    { reminderId: id },
    { repeat: { every: intervalHours * 3600000 }, jobId: jobName(id) },
  );
}

/** Ending removes the repeating job and resuming adds it back; pausing keeps it because the worker skips a paused reminder. */
export async function syncReminderJob(reminder: { id: string; status: string; intervalHours: number }) {
  if (reminder.status === 'ended') await removeReminderJob(reminder.id, reminder.intervalHours);
  if (reminder.status === 'active') await addReminderJob(reminder.id, reminder.intervalHours);
}
