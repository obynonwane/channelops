import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, ne, isNull, asc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaces, spaceMembers, users, channels, announcements, orgEmailDomains } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkSpaceLimit } from '../middleware/plan-limits.js';
import { listSpacesForUser, createSpace, getSpace } from '../repositories/spaces.js';
import type { HonoEnv } from '../hono-types.js';

export const spacesRoute = new Hono<HonoEnv>();

spacesRoute.use(orgContext);

spacesRoute.get('/', async (c) => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const db = getDb();
  const items = await listSpacesForUser(db, userId, orgId);
  return c.json({ spaces: items });
});

// ── GET /spaces/directory — all org spaces with caller's membership status ────

spacesRoute.get('/directory', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();

  const allSpaces = await db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')),
    orderBy: asc(spaces.createdAt),
  });

  const memberships = await db.query.spaceMembers.findMany({
    where: eq(spaceMembers.userId, userId),
    columns: { spaceId: true },
  });
  const memberSet = new Set(memberships.map((m) => m.spaceId));

  return c.json({
    spaces: allSpaces.map((s) => ({ ...s, isMember: memberSet.has(s.id) })),
  });
});

spacesRoute.get('/:id', async (c) => {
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

spacesRoute.post('/', zValidator('json', createSchema), async (c) => {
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
      orgId,
      name,
      createdBy: userId,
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

spacesRoute.patch('/:id', zValidator('json', updateSpaceSchema), async (c) => {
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

// ── POST /spaces/:id/join — self-service join as operator ─────────────────────

spacesRoute.post('/:id/join', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const space = await db.query.spaces.findFirst({
    where: and(eq(spaces.id, id), eq(spaces.orgId, orgId), eq(spaces.status, 'active')),
  });
  if (!space) return c.json({ error: 'Space not found' }, 404);

  await db
    .insert(spaceMembers)
    .values({ spaceId: id, userId, role: 'space_operator', addedBy: userId })
    .onConflictDoNothing();

  return c.json({ ok: true });
});

// ── POST /spaces/:id/leave — self-service leave ────────────────────────────────

spacesRoute.post('/:id/leave', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const space = await db.query.spaces.findFirst({
    where: and(eq(spaces.id, id), eq(spaces.orgId, orgId)),
  });
  if (!space) return c.json({ error: 'Space not found' }, 404);

  await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, id), eq(spaceMembers.userId, userId)));

  return c.json({ ok: true });
});

// ── Space member management ────────────────────────────────────────────────────

const VALID_SPACE_ROLES = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const;

// GET /spaces/:id/members
spacesRoute.get('/:id/members', async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const members = await db.query.spaceMembers.findMany({
    where: eq(spaceMembers.spaceId, spaceId),
  });

  const userIds = members.map((m) => m.userId);
  const memberUsers = userIds.length > 0 ? await db.query.users.findMany({ where: eq(users.orgId, orgId) }) : [];
  const userMap = new Map(memberUsers.map((u) => [u.id, u]));

  const result = members.map((m) => {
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
spacesRoute.post('/:id/members', zValidator('json', addMemberSchema), async (c) => {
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

  const [member] = await db
    .insert(spaceMembers)
    .values({
      spaceId,
      userId,
      role,
      addedBy: currentUserId,
    })
    .returning();

  return c.json({ member }, 201);
});

const updateMemberSchema = z.object({
  role: z.enum(VALID_SPACE_ROLES),
});

// PATCH /spaces/:id/members/:userId
spacesRoute.patch('/:id/members/:userId', zValidator('json', updateMemberSchema), async (c) => {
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
spacesRoute.delete('/:id/members/:userId', async (c) => {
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

  await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetUserId)));

  return c.json({ deleted: true });
});

// ── Approval settings ─────────────────────────────────────────────────────────

// GET /spaces/:id/approval-settings
spacesRoute.get('/:id/approval-settings', async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await db.query.spaces.findFirst({
    where: and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)),
    columns: { approvalMode: true, approvalQuorum: true, approvalDesignated: true },
  });
  if (!space) return c.json({ error: 'Not found' }, 404);

  const designated = space.approvalDesignated ? (JSON.parse(space.approvalDesignated) as string[]) : null;

  return c.json({
    approvalMode: space.approvalMode,
    quorum: space.approvalQuorum,
    designated,
  });
});

// PATCH /spaces/:id/approval-settings
const approvalSettingsSchema = z.object({
  approvalMode: z.boolean().optional(),
  quorum: z.number().int().min(1).max(20).optional(),
  designated: z.array(z.string().uuid()).nullable().optional(),
});

spacesRoute.patch('/:id/approval-settings', zValidator('json', approvalSettingsSchema), async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();
  const body = c.req.valid('json');

  const space = await db.query.spaces.findFirst({
    where: and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)),
  });
  if (!space) return c.json({ error: 'Not found' }, 404);

  const updates: Record<string, unknown> = {};
  if (body.approvalMode !== undefined) updates['approvalMode'] = body.approvalMode;
  if (body.quorum !== undefined) updates['approvalQuorum'] = body.quorum;
  if (body.designated !== undefined) {
    updates['approvalDesignated'] = body.designated !== null ? JSON.stringify(body.designated) : null;
  }

  if (Object.keys(updates).length === 0) return c.json({ error: 'Nothing to update' }, 400);

  const [updated] = await db
    .update(spaces)
    .set(updates)
    .where(and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)))
    .returning({
      approvalMode: spaces.approvalMode,
      approvalQuorum: spaces.approvalQuorum,
      approvalDesignated: spaces.approvalDesignated,
    });

  if (!updated) return c.json({ error: 'Update failed' }, 500);

  const designated = updated.approvalDesignated ? (JSON.parse(updated.approvalDesignated) as string[]) : null;

  return c.json({
    approvalMode: updated.approvalMode,
    quorum: updated.approvalQuorum,
    designated,
  });
});

// ── Archive / Unarchive ───────────────────────────────────────────────────────

// POST /spaces/:id/archive
spacesRoute.post('/:id/archive', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  if (space.status === 'archived') return c.json({ error: 'Space is already archived' }, 400);

  // Cannot archive the last active space
  const activeSpaces = await db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), ne(spaces.status, 'archived')),
    columns: { id: true },
  });
  if (activeSpaces.length <= 1) {
    return c.json({ error: 'You cannot archive your last active Space. Create another Space first.' }, 400);
  }

  const [updated] = await db
    .update(spaces)
    .set({ status: 'archived', archivedAt: new Date(), archivedBy: userId })
    .where(and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)))
    .returning();

  return c.json({ space: updated });
});

// POST /spaces/:id/unarchive
spacesRoute.post('/:id/unarchive', async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  if (space.status !== 'archived') return c.json({ error: 'Space is not archived' }, 400);

  const [updated] = await db
    .update(spaces)
    .set({ status: 'active', archivedAt: null, archivedBy: null })
    .where(and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)))
    .returning();

  return c.json({ space: updated });
});

// ── Cross-Space Send ──────────────────────────────────────────────────────────

const crossSpaceSendSchema = z.object({
  announcementId: z.string().uuid(),
});

// POST /spaces/cross-space-send — Org Admin/Owner only
// Fans out an existing draft announcement to all active Spaces in the org.
spacesRoute.post('/cross-space-send', zValidator('json', crossSpaceSendSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { announcementId } = c.req.valid('json');
  const db = getDb();

  // Only org admins/owners may cross-space send
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { orgRole: true },
  });
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only Org Admins and Owners can send to all Spaces' }, 403);
  }

  // Validate the source announcement belongs to this org
  const source = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!source) return c.json({ error: 'Announcement not found' }, 404);
  if (!['draft', 'approved'].includes(source.status)) {
    return c.json({ error: 'Only draft or approved announcements can be cross-space sent' }, 400);
  }

  // Get all active spaces
  const activeSpaces = await db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), ne(spaces.status, 'archived')),
    columns: { id: true, name: true },
  });

  if (activeSpaces.length === 0) {
    return c.json({ error: 'No active Spaces found' }, 400);
  }

  // Create a copy of the announcement in each space that doesn't already have it
  const created: string[] = [];
  for (const sp of activeSpaces) {
    if (sp.id === source.spaceId) {
      // The source space — use the original announcement
      created.push(source.id);
      continue;
    }
    // Insert a copy for this space
    const [copy] = await db
      .insert(announcements)
      .values({
        orgId,
        spaceId: sp.id,
        createdBy: userId,
        title: source.title,
        source: source.source,
        status: 'draft',
        emailSubject: source.emailSubject,
      })
      .returning({ id: announcements.id });
    if (copy) created.push(copy.id);
  }

  return c.json(
    {
      spaceCount: activeSpaces.length,
      announcementIds: created,
      message: `Announcement queued for ${activeSpaces.length} Space${activeSpaces.length === 1 ? '' : 's'}`,
    },
    201,
  );
});

// ── PATCH /spaces/:id/email-sender — configure per-space email sender ─────────

const emailSenderSchema = z.object({
  emailDomainId: z.string().uuid().nullable().optional(),
  emailFromAddress: z.string().max(80).optional(),
  emailFromName: z.string().max(80).optional(),
});

spacesRoute.patch('/:id/email-sender', zValidator('json', emailSenderSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const space = await getSpace(db, id, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  // If a domain ID is given, verify it belongs to this org
  if (body.emailDomainId) {
    const domain = await db.query.orgEmailDomains.findFirst({
      where: and(eq(orgEmailDomains.id, body.emailDomainId), eq(orgEmailDomains.orgId, orgId)),
    });
    if (!domain) return c.json({ error: 'Domain not found in this organisation' }, 404);
  }

  const updates: Partial<typeof spaces.$inferInsert> = {};
  if ('emailDomainId' in body) updates.emailDomainId = body.emailDomainId ?? null;
  if ('emailFromAddress' in body) updates.emailFromAddress = body.emailFromAddress ?? '';
  if ('emailFromName' in body) updates.emailFromName = body.emailFromName ?? '';

  const [updated] = await db
    .update(spaces)
    .set(updates)
    .where(and(eq(spaces.id, id), eq(spaces.orgId, orgId)))
    .returning();

  return c.json({ space: updated });
});
