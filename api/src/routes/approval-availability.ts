import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, ne } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const approvalAvailabilityRoute = new Hono<HonoEnv>();

approvalAvailabilityRoute.use(orgContext);

// GET /api/approval-availability — get my OOO status
approvalAvailabilityRoute.get('/', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();

  const me = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { approvalUnavailableUntil: true, approvalBackupUserId: true },
  });

  if (!me) return c.json({ error: 'User not found' }, 404);

  const now = new Date();
  const isUnavailable = !!(me.approvalUnavailableUntil && me.approvalUnavailableUntil > now);

  let backupUser: { id: string; name: string; email: string } | null = null;
  if (me.approvalBackupUserId) {
    const backup = await db.query.users.findFirst({
      where: eq(users.id, me.approvalBackupUserId),
      columns: { id: true, name: true, email: true },
    });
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
    const backup = await db.query.users.findFirst({
      where: and(eq(users.id, body.backupUserId), eq(users.orgId, orgId), ne(users.id, userId)),
      columns: { id: true },
    });
    if (!backup) return c.json({ error: 'Backup user not found in this organisation' }, 404);
  }

  const updates: Record<string, Date | string | null> = {};
  if (body.unavailableUntil !== undefined) {
    updates['approvalUnavailableUntil'] = body.unavailableUntil ? new Date(body.unavailableUntil) : null;
  }
  if (body.backupUserId !== undefined) {
    updates['approvalBackupUserId'] = body.backupUserId;
  }

  await db
    .update(users)
    .set(updates)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)));

  return c.json({ ok: true });
});

// GET /api/approval-availability/org-members — list users that can be set as backup
approvalAvailabilityRoute.get('/org-members', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();

  const members = await db.query.users.findMany({
    where: and(eq(users.orgId, orgId), ne(users.id, userId)),
    columns: { id: true, name: true, email: true, orgRole: true },
  });

  return c.json({ members });
});
