import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  findOtherMemberId,
  getApprovalAvailability,
  getUserContact,
  setApprovalAvailability,
} from '../repositories/users.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { otherMembersPage } from '../services/small-lists.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const approvalAvailabilityRoute = new Hono<HonoEnv>();

approvalAvailabilityRoute.use(orgContext);

// GET /api/approval-availability — get my OOO status
approvalAvailabilityRoute.get('/', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();

  const me = await getApprovalAvailability(db, orgId, userId);
  if (!me) return c.json({ error: 'User not found' }, 404);

  const now = new Date();
  const isUnavailable = !!(me.approvalUnavailableUntil && me.approvalUnavailableUntil > now);

  let backupUser: { id: string; name: string; email: string } | null = null;
  if (me.approvalBackupUserId) {
    const backup = await getUserContact(db, orgId, me.approvalBackupUserId);
    if (backup) backupUser = backup;
  }

  return c.json({
    available: !isUnavailable,
    unavailableUntil: me.approvalUnavailableUntil?.toISOString() ?? null,
    backupUser,
  });
});

const patchSchema = z.object({
  unavailableUntil: z.string().datetime().nullable().optional(),
  backupUserId: z.string().uuid().nullable().optional(),
});

// PATCH /api/approval-availability — set OOO until date + backup user
approvalAvailabilityRoute.patch('/', zValidator('json', patchSchema), async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  // Validate backup user is in the same org
  if (body.backupUserId) {
    const backup = await findOtherMemberId(db, orgId, userId, body.backupUserId);
    if (!backup) return c.json({ error: 'Backup user not found in this organisation' }, 404);
  }

  const updates: Record<string, Date | string | null> = {};
  if (body.unavailableUntil !== undefined) {
    updates['approvalUnavailableUntil'] = body.unavailableUntil ? new Date(body.unavailableUntil) : null;
  }
  if (body.backupUserId !== undefined) {
    updates['approvalBackupUserId'] = body.backupUserId;
  }

  await setApprovalAvailability(db, orgId, userId, updates);
  return c.json({ ok: true });
});

// GET /api/approval-availability/org-members — list users that can be set as backup
approvalAvailabilityRoute.get('/org-members', zValidator('query', pageQuery), async (c) => {
  const page = await otherMembersPage(getDb(), c.get('orgId'), c.get('userId'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ members: items, ...rest });
});
