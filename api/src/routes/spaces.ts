import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { createDraftCopy, getAnnouncement } from '../repositories/announcements.js';
import { getEmailDomain } from '../repositories/org-email-domains.js';
import { getUserInOrg, getUserOrgRole } from '../repositories/users.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { directoryPage, mySpacesPage, nonMembersPage, spaceMembersPage } from '../services/small-lists.js';
import { canManageSpace, isOrgOwner } from '../lib/space-access.js';
import {
  requireOrgAdmin,
  requireSender,
  requireSpaceManager,
  requireSpaceRunner,
  requireSpaceUpdateAccess,
} from '../middleware/space-access.js';
import { listAdderNames, listMyPendingRequests, summariseSpaces } from '../repositories/space-join-requests.js';
import { LAST_SPACE, leaveSpace } from '../services/space-leave.js';
import { orgContext } from '../middleware/org-context.js';
import {
  countActiveSpaces,
  createSpace,
  createSpaceMember,
  getActiveSpace,
  getSpace,
  getSpaceMember,
  joinSpace,
  countNonArchivedSpaces,
  listNonArchivedSpaces,
  listUserSpaceIds,
  removeSpaceMember,
  spaceExistsInOrg,
  updateSpace,
  updateSpaceApprovalSettings,
  updateSpaceMemberRole,
} from '../repositories/spaces.js';
import type { SpaceChanges } from '../repositories/spaces.js';
import type { HonoEnv } from '../hono-types.js';

export const spacesRoute = new Hono<HonoEnv>();

spacesRoute.use(orgContext);

spacesRoute.get('/', zValidator('query', pageQuery), async (c) => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const db = getDb();
  const page = await mySpacesPage(db, userId, orgId, c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ spaces: items, activeSpaceCount: await countActiveSpaces(db, orgId), ...rest });
});

// ── GET /spaces/directory — all org spaces with caller's membership status ────

spacesRoute.get('/directory', zValidator('query', pageQuery), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();

  const page = await directoryPage(db, orgId, c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items: allSpaces, ...rest } = page;
  const spaceIds = allSpaces.map((s) => s.id);

  const memberships = await listUserSpaceIds(db, userId);
  const roleBySpace = new Map(memberships.map((m) => [m.spaceId, m.role]));
  const [summaries, adders, myPending] = await Promise.all([
    summariseSpaces(db, orgId, spaceIds),
    listAdderNames(db, orgId, userId, spaceIds),
    listMyPendingRequests(db, orgId, userId),
  ]);
  const myRequests = new Map(myPending.map((r) => [r.spaceId, r]));

  return c.json({
    spaces: allSpaces.map((s) => ({
      ...s,
      isMember: roleBySpace.has(s.id),
      myRole: roleBySpace.get(s.id) ?? null,
      memberCount: summaries.get(s.id)?.memberCount ?? 0,
      admins: summaries.get(s.id)?.admins ?? [],
      myRequest: myRequests.get(s.id) ?? null,
      addedByName: adders.get(s.id) ?? null,
    })),
    ...rest,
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

spacesRoute.post(
  '/',
  requireSender('You need to be able to send to create a Space.'),
  zValidator('json', createSchema),
  async (c) => {
    const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
    const { name, description } = c.req.valid('json');
    const db = getDb();

    try {
      const space = await createSpace(db, {
        orgId,
        name,
        createdBy: userId,
        ...(description !== undefined && { description }),
      });
      return c.json({ space }, 201);
    } catch (err) {
      console.error('[spaces] create failed', err);
      return c.json({ error: 'Could not create the Space. Please try again.' }, 400);
    }
  },
);

const updateSpaceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  approvalMode: z.boolean().optional(),
  openToJoin: z.boolean().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

/** True when archiving would leave the organisation without an active Space. */
async function isLastActiveSpace(db: ReturnType<typeof getDb>, orgId: string): Promise<boolean> {
  return (await countNonArchivedSpaces(db, orgId)) <= 1;
}

spacesRoute.patch('/:id', requireSpaceUpdateAccess, zValidator('json', updateSpaceSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getSpace(db, id, orgId);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  if (body.status === 'archived' && (await isLastActiveSpace(db, orgId))) {
    return c.json({ error: 'You cannot archive your last active Space. Create another Space first.' }, 400);
  }

  const updated = await updateSpace(db, orgId, id, {
    ...(body.name !== undefined && { name: body.name }),
    ...(body.description !== undefined && { description: body.description }),
    ...(body.approvalMode !== undefined && { approvalMode: body.approvalMode }),
    ...(body.openToJoin !== undefined && { openToJoin: body.openToJoin }),
    ...(body.status !== undefined && {
      status: body.status,
      archivedAt: body.status === 'archived' ? new Date() : null,
    }),
  });

  return c.json({ space: updated });
});

// ── POST /spaces/:id/join — self-service join as operator ─────────────────────

spacesRoute.post('/:id/join', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const space = await getActiveSpace(db, orgId, id);
  if (!space) return c.json({ error: 'Space not found' }, 404);

  // The Org Owner may join any Space and has full rights in it. Anyone else may only join a Space an admin has opened,
  // and joins read-only until an admin gives them a role that can send.
  if (await getSpaceMember(db, id, userId)) {
    return c.json({ ok: true });
  }
  if (isOrgOwner(c.get('orgRole'))) {
    await joinSpace(db, id, userId, 'space_admin');
  } else if (space.openToJoin) {
    await joinSpace(db, id, userId, 'space_viewer');
  } else {
    return c.json({ error: 'This Space is not open to join. Ask a Space Admin to add you.' }, 403);
  }

  return c.json({ ok: true });
});

// ── POST /spaces/:id/leave — self-service leave ────────────────────────────────

spacesRoute.post('/:id/leave', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  if (!(await spaceExistsInOrg(db, orgId, id))) return c.json({ error: 'Space not found' }, 404);

  if ((await leaveSpace(db, orgId, userId, id)) === 'last_space') return c.json({ error: LAST_SPACE }, 409);

  return c.json({ ok: true });
});

// ── Space member management ────────────────────────────────────────────────────

const VALID_SPACE_ROLES = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const;

// GET /spaces/:id/members
spacesRoute.get('/:id/members', zValidator('query', pageQuery), async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);

  const page = await spaceMembersPage(db, orgId, spaceId, c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ members: items.map(({ id: _id, ...member }) => member), ...rest });
});

// GET /spaces/:id/member-candidates — the organisation's people who could be added to this Space
spacesRoute.get(
  '/:id/member-candidates',
  requireSpaceRunner('Only a Space Admin or Operator of this Space, an Org Admin or the Org Owner can add people'),
  zValidator('query', pageQuery),
  async (c) => {
    const db = getDb();
    const space = await getSpace(db, c.req.param('id'), c.get('orgId'));
    if (!space) return c.json({ error: 'Not found' }, 404);
    const page = await nonMembersPage(db, c.get('orgId'), space.id, c.req.valid('query'));
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const { items, ...rest } = page;
    return c.json({ users: items, ...rest });
  },
);

const addMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(VALID_SPACE_ROLES),
});

// POST /spaces/:id/members
spacesRoute.post(
  '/:id/members',
  requireSpaceRunner('Only a Space Admin or Operator of this Space, an Org Admin or the Org Owner can add people'),
  zValidator('json', addMemberSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const currentUserId = c.get('userId');
    const spaceId = c.req.param('id');
    const { userId, role } = c.req.valid('json');
    const db = getDb();

    if (role === 'space_admin' && !(await canManageSpace(db, currentUserId, c.get('orgRole'), spaceId))) {
      return c.json({ error: 'Only a Space Admin can make someone a Space Admin.' }, 403);
    }

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    const targetUser = await getUserInOrg(db, orgId, userId);
    if (!targetUser) return c.json({ error: 'User not found in this organisation' }, 404);

    const existing = await getSpaceMember(db, spaceId, userId);
    if (existing) return c.json({ error: 'User is already a member of this space' }, 409);

    const member = await createSpaceMember(db, { spaceId, userId, role, addedBy: currentUserId });

    return c.json({ member }, 201);
  },
);

const updateMemberSchema = z.object({
  role: z.enum(VALID_SPACE_ROLES),
});

// PATCH /spaces/:id/members/:userId
spacesRoute.patch(
  '/:id/members/:userId',
  requireSpaceManager('Only a Space Admin of this Space, an Org Admin or the Org Owner can manage its members'),
  zValidator('json', updateMemberSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const spaceId = c.req.param('id');
    const targetUserId = c.req.param('userId');
    const { role } = c.req.valid('json');
    const db = getDb();

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    const existing = await getSpaceMember(db, spaceId, targetUserId);
    if (!existing) return c.json({ error: 'Member not found' }, 404);

    const updated = await updateSpaceMemberRole(db, spaceId, targetUserId, role);

    return c.json({ member: updated });
  },
);

// DELETE /spaces/:id/members/:userId
spacesRoute.delete(
  '/:id/members/:userId',
  requireSpaceManager('Only a Space Admin of this Space, an Org Admin or the Org Owner can manage its members'),
  async (c) => {
    const orgId = c.get('orgId');
    const spaceId = c.req.param('id');
    const targetUserId = c.req.param('userId');
    const db = getDb();

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    const existing = await getSpaceMember(db, spaceId, targetUserId);
    if (!existing) return c.json({ error: 'Member not found' }, 404);

    await removeSpaceMember(db, spaceId, targetUserId);

    return c.json({ deleted: true });
  },
);

// ── Approval settings ─────────────────────────────────────────────────────────

// GET /spaces/:id/approval-settings
spacesRoute.get('/:id/approval-settings', async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('id');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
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

spacesRoute.patch(
  '/:id/approval-settings',
  requireSpaceManager(
    'Only a Space Admin of this Space, an Org Admin or the Org Owner can change its approval settings',
  ),
  zValidator('json', approvalSettingsSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const spaceId = c.req.param('id');
    const db = getDb();
    const body = c.req.valid('json');

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    const updates: Record<string, unknown> = {};
    if (body.approvalMode !== undefined) updates['approvalMode'] = body.approvalMode;
    if (body.quorum !== undefined) updates['approvalQuorum'] = body.quorum;
    if (body.designated !== undefined) {
      updates['approvalDesignated'] = body.designated !== null ? JSON.stringify(body.designated) : null;
    }

    if (Object.keys(updates).length === 0) return c.json({ error: 'Nothing to update' }, 400);

    const updated = await updateSpaceApprovalSettings(db, orgId, spaceId, updates);

    if (!updated) return c.json({ error: 'Update failed' }, 500);

    const designated = updated.approvalDesignated ? (JSON.parse(updated.approvalDesignated) as string[]) : null;

    return c.json({
      approvalMode: updated.approvalMode,
      quorum: updated.approvalQuorum,
      designated,
    });
  },
);

// ── Archive / Unarchive ───────────────────────────────────────────────────────

// POST /spaces/:id/archive
spacesRoute.post(
  '/:id/archive',
  requireOrgAdmin('Only Org Owners and Org Admins can archive or unarchive a Space'),
  async (c) => {
    const orgId = c.get('orgId');
    const userId = c.get('userId');
    const spaceId = c.req.param('id');
    const db = getDb();

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    if (space.status === 'archived') return c.json({ error: 'Space is already archived' }, 400);

    // Cannot archive the last active space
    if ((await countNonArchivedSpaces(db, orgId)) <= 1) {
      return c.json({ error: 'You cannot archive your last active Space. Create another Space first.' }, 400);
    }

    const updated = await updateSpace(db, orgId, spaceId, {
      status: 'archived',
      archivedAt: new Date(),
      archivedBy: userId,
    });

    return c.json({ space: updated });
  },
);

// POST /spaces/:id/unarchive
spacesRoute.post(
  '/:id/unarchive',
  requireOrgAdmin('Only Org Owners and Org Admins can archive or unarchive a Space'),
  async (c) => {
    const orgId = c.get('orgId');
    const spaceId = c.req.param('id');
    const db = getDb();

    const space = await getSpace(db, spaceId, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    if (space.status !== 'archived') return c.json({ error: 'Space is not archived' }, 400);

    const updated = await updateSpace(db, orgId, spaceId, { status: 'active', archivedAt: null, archivedBy: null });

    return c.json({ space: updated });
  },
);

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
  const user = await getUserOrgRole(db, userId, orgId);
  if (!user?.orgRole || !['org_owner', 'org_admin'].includes(user.orgRole)) {
    return c.json({ error: 'Only Org Admins and Owners can send to all Spaces' }, 403);
  }

  // Validate the source announcement belongs to this org
  const source = await getAnnouncement(db, announcementId, orgId);
  if (!source) return c.json({ error: 'Announcement not found' }, 404);
  if (!['draft', 'approved'].includes(source.status)) {
    return c.json({ error: 'Only draft or approved announcements can be cross-space sent' }, 400);
  }

  // Get all active spaces
  const activeSpaces = await listNonArchivedSpaces(db, orgId);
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
    const copyId = await createDraftCopy(db, {
      orgId,
      spaceId: sp.id,
      createdBy: userId,
      title: source.title,
      source: source.source,
      emailSubject: source.emailSubject,
    });
    if (copyId) created.push(copyId);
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

spacesRoute.patch(
  '/:id/email-sender',
  requireSpaceManager('Only a Space Admin of this Space, an Org Admin or the Org Owner can change its email sender'),
  zValidator('json', emailSenderSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const id = c.req.param('id');
    const body = c.req.valid('json');
    const db = getDb();

    const space = await getSpace(db, id, orgId);
    if (!space) return c.json({ error: 'Not found' }, 404);

    // If a domain ID is given, verify it belongs to this org
    if (body.emailDomainId) {
      const domain = await getEmailDomain(db, orgId, body.emailDomainId);
      if (!domain) return c.json({ error: 'Domain not found in this organisation' }, 404);
    }

    const updates: SpaceChanges = {};
    if ('emailDomainId' in body) updates.emailDomainId = body.emailDomainId ?? null;
    if ('emailFromAddress' in body) updates.emailFromAddress = body.emailFromAddress ?? '';
    if ('emailFromName' in body) updates.emailFromName = body.emailFromName ?? '';

    const updated = await updateSpace(db, orgId, id, updates);

    return c.json({ space: updated });
  },
);
