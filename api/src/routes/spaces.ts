import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaces, spaceMembers, users } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkSpaceLimit } from '../middleware/plan-limits.js';
import { listSpacesForUser, createSpace, getSpace } from '../repositories/spaces.js';
import type { HonoEnv } from '../hono-types.js';

export const spacesRoute = new Hono<HonoEnv>();

spacesRoute.use(orgContext);

spacesRoute.get('/', async c => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const db = getDb();
  const items = await listSpacesForUser(db, userId, orgId);
  return c.json({ spaces: items });
});

spacesRoute.get('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const space = await getSpace(db, id, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  return c.json({ space });
});

const createSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
});

spacesRoute.post('/', zValidator('json', createSchema), async c => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const { name, description } = c.req.valid('json');
  const db = getDb();

  try {
    await checkSpaceLimit(db, orgId);
  } catch (err) {
    return c.json({ error: String(err) }, 402);
  }

  try {
    const space = await createSpace(db, {
      orgId, name, createdBy: userId,
      ...(description !== undefined && { description }),
    });
    return c.json({ space }, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

const updateSpaceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  approvalMode: z.boolean().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

spacesRoute.patch('/:id', zValidator('json', updateSpaceSchema), async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getSpace(db, id, orgId);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(spaces)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.approvalMode !== undefined && { approvalMode: body.approvalMode }),
      ...(body.status !== undefined && {
        status: body.status,
        archivedAt: body.status === 'archived' ? new Date() : null,
      }),
    })
    .where(and(eq(spaces.id, id), eq(spaces.orgId, orgId)))
    .returning();

  return c.json({ space: updated });
});

// ── Space member management ────────────────────────────────────────────────────

const VALID_SPACE_ROLES = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const;

// GET /spaces/:id/members
spacesRoute.get('/:id/members', async c => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const members = await db.query.spaceMembers.findMany({
    where: eq(spaceMembers.spaceId, spaceId),
  });

  const userIds = members.map(m => m.userId);
  const memberUsers = userIds.length > 0
    ? await db.query.users.findMany({ where: eq(users.orgId, orgId) })
    : [];
  const userMap = new Map(memberUsers.map(u => [u.id, u]));

  const result = members.map(m => {
    const u = userMap.get(m.userId);
    return {
      userId: m.userId,
      name: u?.name ?? '',
      email: u?.email ?? '',
      role: m.role,
      addedAt: m.addedAt,
    };
  });

  return c.json({ members: result });
});

const addMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(VALID_SPACE_ROLES),
});

// POST /spaces/:id/members
spacesRoute.post('/:id/members', zValidator('json', addMemberSchema), async c => {
  const orgId = c.get('orgId');
  const currentUserId = c.get('userId');
  const spaceId = c.req.param('id');
  const { userId, role } = c.req.valid('json');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const targetUser = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
  });
  if (!targetUser) return c.json({ error: 'User not found in this organisation' }, 404);

  const existing = await db.query.spaceMembers.findFirst({
    where: and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)),
  });
  if (existing) return c.json({ error: 'User is already a member of this space' }, 409);

  const [member] = await db.insert(spaceMembers).values({
    spaceId,
    userId,
    role,
    addedBy: currentUserId,
  }).returning();

  return c.json({ member }, 201);
});

const updateMemberSchema = z.object({
  role: z.enum(VALID_SPACE_ROLES),
});

// PATCH /spaces/:id/members/:userId
spacesRoute.patch('/:id/members/:userId', zValidator('json', updateMemberSchema), async c => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  const { role } = c.req.valid('json');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const existing = await db.query.spaceMembers.findFirst({
    where: and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetUserId)),
  });
  if (!existing) return c.json({ error: 'Member not found' }, 404);

  const [updated] = await db
    .update(spaceMembers)
    .set({ role })
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetUserId)))
    .returning();

  return c.json({ member: updated });
});

// DELETE /spaces/:id/members/:userId
spacesRoute.delete('/:id/members/:userId', async c => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const existing = await db.query.spaceMembers.findFirst({
    where: and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetUserId)),
  });
  if (!existing) return c.json({ error: 'Member not found' }, 404);

  await db
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetUserId)));

  return c.json({ deleted: true });
});
