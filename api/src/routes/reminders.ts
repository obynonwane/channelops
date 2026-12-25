import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import {
  createReminderConfig,
  getReminderConfig,
  updateReminderStatus,
  addReminderTargets,
  listReminderTargets,
  acknowledgeTarget,
} from '../repositories/reminders.js';
import { reminderFor } from '../services/reminder-access.js';
import { addReminderJob, syncReminderJob } from '../services/reminder-schedule.js';
import { callerOf, canOperateSpace, canSeeSpace, resolveSpaceScope } from '../lib/space-access.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../lib/paging.js';
import { remindersPage } from '../services/reminder-list.js';
import { readOnlyMessage } from '../services/can-send.js';
import { assertAllowedUrl } from '../lib/safe-fetch.js';
import { editReminder } from '../services/reminder-update.js';
import { prepareReminderTargets } from '../services/reminder-recipients.js';
import { checkViaChoice, viaRefusalFor } from '../services/via-connections.js';
import { logActivity } from '../services/activity.js';
import type { HonoEnv } from '../hono-types.js';

const SPACE_NOT_FOUND = 'Space not found';

export const remindersRoute = new Hono<HonoEnv>();

remindersRoute.use(orgContext);

const listQuery = pageQuery.extend({
  spaceId: z.string().optional(),
  q: searchQuery,
  status: z.enum(['active', 'paused', 'ended']).optional(),
});

// List reminders one page at a time, newest first (optionally for one Space).
remindersRoute.get('/', zValidator('query', listQuery), async (c) => {
  const { spaceId, limit, cursor, ...filter } = c.req.valid('query');
  const db = getDb();
  try {
    const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const page = await remindersPage(db, c.get('orgId'), { ...filter, scope }, { limit, cursor });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json(page);
  } catch {
    return c.json({ error: 'Failed to load reminders' }, 500);
  }
});

// Get one reminder
remindersRoute.get('/:id', async (c) => {
  const id = c.req.param('id');
  const db = getDb();
  try {
    const access = await reminderFor(db, callerOf(c), id, false);
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const reminder = access.reminder;
    const targets = await listReminderTargets(db, id);
    return c.json({ reminder, targets });
  } catch {
    return c.json({ error: 'Failed to load reminder' }, 500);
  }
});

const ENDED_MESSAGE = 'This reminder has ended and cannot be changed.';

const timeZone = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'That is not a time zone we know.');
const allowedUrl = z.string().refine((raw) => {
  try {
    assertAllowedUrl(raw, true);
    return true;
  } catch {
    return false;
  }
}, 'That attachment address is not allowed.');
const attachmentUrls = z.array(allowedUrl).max(5);
const futureDeadline = z
  .string()
  .datetime()
  .refine((value) => new Date(value) > new Date(), 'The deadline must be in the future.');

const createSchema = z.object({
  spaceId: z.string().uuid(),
  title: z.string().min(1).max(200),
  message: z.string().min(1),
  intervalHours: z.number().int().min(1).max(720).optional(),
  deadlineAt: futureDeadline.optional(),
  maxSends: z.number().int().min(1).max(100).optional(),
  timeZone: timeZone.optional(),
  attachmentUrls: attachmentUrls.optional(),
  announcementId: z.string().uuid().optional(),
  channelIds: z.array(z.string().uuid()).optional(),
  audienceIds: z.array(z.string().uuid()).optional(),
  viaConnections: z.record(z.string(), z.string().uuid()).optional(),
});

// Create a reminder
remindersRoute.post('/', zValidator('json', createSchema), async (c) => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const body = c.req.valid('json');
  const db = getDb();
  const caller = callerOf(c);
  if (!(await canSeeSpace(db, caller, body.spaceId))) return c.json({ error: SPACE_NOT_FOUND }, 404);
  if (!(await canOperateSpace(db, userId, caller.orgRole, body.spaceId))) {
    return c.json({ error: 'You need to be an operator in this space to do this.' }, 403);
  }

  const blocked = await readOnlyMessage(db, orgId);
  if (blocked) return c.json({ error: blocked }, 402);

  const prepared = await prepareReminderTargets(db, orgId, body);
  if (!prepared.ok) return c.json({ error: prepared.error }, prepared.status);
  const via = body.viaConnections ?? {};
  const unfit = (await checkViaChoice(db, orgId, via)) ?? (await viaRefusalFor(db, orgId, prepared.channelIds, via));
  if (unfit) return c.json({ error: unfit }, 400);

  const reminder = await createReminderConfig(db, {
    orgId,
    spaceId: body.spaceId,
    announcementId: body.announcementId,
    title: body.title,
    message: body.message,
    createdBy: userId,
    intervalHours: body.intervalHours,
    deadlineAt: body.deadlineAt ? new Date(body.deadlineAt) : undefined,
    maxSends: body.maxSends,
    timeZone: body.timeZone,
    attachmentUrls: body.attachmentUrls,
    viaConnections: via,
    env: prepared.env,
  });

  const targets = await addReminderTargets(db, reminder.id, prepared.channelIds);

  await addReminderJob(reminder.id, reminder.intervalHours);

  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'reminder.created',
    spaceId: body.spaceId,
    targetType: 'reminder',
    targetId: reminder.id,
    metadata: { title: body.title },
  });
  return c.json({ reminder, targets }, 201);
});

const updateSchema = z
  .object({
    title: z.string().min(1).max(200),
    message: z.string().min(1),
    intervalHours: z.number().int().min(1).max(720),
    deadlineAt: futureDeadline.nullable(),
    maxSends: z.number().int().min(1).max(100),
    timeZone,
    attachmentUrls,
    channelIds: z.array(z.string().uuid()),
    audienceIds: z.array(z.string().uuid()),
    viaConnections: z.record(z.string(), z.string().uuid()),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change.')
  .refine(
    (body) => (body.channelIds === undefined) === (body.audienceIds === undefined),
    'Send the chosen channels and audiences together.',
  );

// Change an active or paused reminder; it applies from the next round and nothing is sent now
remindersRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const db = getDb();
  const id = c.req.param('id');
  const caller = { orgId: c.get('orgId'), userId: c.get('userId'), orgRole: c.get('orgRole') };
  const result = await editReminder(db, caller, id, c.req.valid('json'));
  if (!result.ok) return c.json({ error: result.error }, result.status);
  await logActivity(db, {
    orgId: caller.orgId,
    actorId: caller.userId,
    action: 'reminder.updated',
    spaceId: result.reminder.spaceId,
    targetType: 'reminder',
    targetId: id,
    metadata: { title: result.reminder.title, changed: result.changed },
  });
  return c.json({ reminder: result.reminder, targets: result.targets });
});

// Pause / resume / end a reminder
remindersRoute.post('/:id/:action', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const action = c.req.param('action');
  const db = getDb();

  const statusMap: Record<string, 'active' | 'paused' | 'ended'> = {
    pause: 'paused',
    resume: 'active',
    end: 'ended',
  };
  const status = statusMap[action];
  if (!status) return c.json({ error: 'Unknown action' }, 400);
  if (status === 'active') {
    const blocked = await readOnlyMessage(db, orgId);
    if (blocked) return c.json({ error: blocked }, 402);
  }

  const access = await reminderFor(db, callerOf(c), id, true);
  if (!access.ok) return c.json({ error: access.error }, access.status);

  if (access.reminder.status === 'ended') return c.json({ error: ENDED_MESSAGE }, 409);

  try {
    const userId = c.get('userId');
    const reminder = await updateReminderStatus(db, id, orgId, status);

    // Pausing keeps the job (the worker skips a paused reminder). Resuming adds it again, which is a no-op when it exists
    // and restores it after an edit changed the interval while paused.
    await syncReminderJob(reminder);

    const actionMap: Record<string, string> = {
      paused: 'reminder.paused',
      active: 'reminder.resumed',
      ended: 'reminder.ended',
    };
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: actionMap[status] ?? `reminder.${status}`,
      spaceId: reminder.spaceId,
      targetType: 'reminder',
      targetId: id,
      metadata: { title: reminder.title },
    });
    return c.json({ reminder });
  } catch (err) {
    const msg = String(err);
    const isNotFound = msg.toLowerCase().includes('not found') || msg.includes('404');
    return c.json({ error: msg }, isNotFound ? 404 : 400);
  }
});

// Mark a target acknowledged (called from webhook or manually)
remindersRoute.post('/:id/targets/:channelId/ack', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const channelId = c.req.param('channelId');
  const db = getDb();

  const access = await reminderFor(db, callerOf(c), id, true);
  if (!access.ok) return c.json({ error: access.error }, access.status);

  await acknowledgeTarget(db, id, channelId);
  return c.json({ ok: true });
});
