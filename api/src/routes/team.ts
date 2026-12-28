import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { randomBytes } from 'crypto';
import { orgContext } from '../middleware/org-context.js';
import { getDb, getOwnerDb } from '../database.js';
import { createInvite, revokeInvite, getInviteByToken, getPendingInvite } from '../repositories/team.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { pendingInvitesPage, teamMembersPage } from '../services/small-lists.js';
import { getOrg } from '../repositories/orgs.js';
import { getSpace } from '../repositories/spaces.js';
import { getUserById, transferOrgOwnership } from '../repositories/users.js';
import { cancelRemoval, previewRemoval, RemovalError, requestRemoval } from '../services/seat-removal.js';
import { resetTwoFactor, TwoFactorResetError } from '../services/two-factor.js';
import { sendInviteEmail } from '../services/invite-email.js';
import { orgFromEmail, orgFromProvider } from '../lib/org-url.js';
import type { HonoEnv } from '../hono-types.js';

export const teamRoute = new Hono<HonoEnv>();

teamRoute.use(orgContext);

/**
 * Names and roles for the spaces an invite grants, or null when any of them is not in the organisation: accepting the
 * invite adds the person to these spaces with these roles.
 */
async function resolveInviteSpaces(
  db: ReturnType<typeof getDb>,
  orgId: string,
  spaces: { spaceId: string; role: string }[],
) {
  const details: { name: string; role: string }[] = [];
  for (const sa of spaces) {
    const space = await getSpace(db, sa.spaceId, orgId);
    if (!space) return null;
    details.push({ name: space.name, role: sa.role });
  }
  return details;
}

// GET /api/team — list org members
teamRoute.get('/', zValidator('query', pageQuery), async (c) => {
  const page = await teamMembersPage(getDb(), c.get('orgId'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ members: items, ...rest });
});

// GET /api/team/invites — list pending invites
teamRoute.get('/invites', zValidator('query', pageQuery), async (c) => {
  const page = await pendingInvitesPage(getDb(), c.get('orgId'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ invites: items, ...rest });
});

const inviteSchema = z.object({
  email: z.email(),
  orgRole: z.enum(['org_admin']).nullable().optional(),
  spaces: z
    .array(
      z.object({
        spaceId: z.string().uuid(),
        role: z.enum(['space_admin', 'space_operator', 'space_drafter', 'space_viewer']),
      }),
    )
    .default([]),
});

// POST /api/team/invite — send invite
teamRoute.post('/invite', zValidator('json', inviteSchema), async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const org = await getOrg(db, orgId);
  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  const inviter = await getUserById(db, userId);

  const spaceDetails = await resolveInviteSpaces(db, orgId, body.spaces);
  if (!spaceDetails) return c.json({ error: 'Space not found in this organisation' }, 404);
  const token = randomBytes(32).toString('hex');

  const invite = await createInvite(db, {
    orgId,
    email: body.email,
    orgRole: body.orgRole ?? null,
    invitedBy: userId,
    token,
    spaceAssignments: body.spaces,
  });

  try {
    await sendInviteEmail({
      to: body.email,
      orgName: org.displayName ?? org.name,
      inviterName: inviter?.name ?? 'Your team',
      spaces: spaceDetails,
      token,
      fromEmail: orgFromEmail(org),
      fromProvider: orgFromProvider(org),
      orgId: org.id,
      ...(org.emailFromName && { fromName: org.emailFromName }),
    });
  } catch (err) {
    // Log and continue — invite record is created; user can resend
    console.error('[team] email send failed:', err);
  }

  return c.json({ invite }, 201);
});

// DELETE /api/team/invites/:id — revoke
teamRoute.delete('/invites/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  await revokeInvite(db, id, orgId);
  return c.json({ ok: true });
});

// POST /api/team/transfer-ownership — transfer org ownership to another admin
teamRoute.post('/transfer-ownership', zValidator('json', z.object({ newOwnerId: z.string().uuid() })), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { newOwnerId } = c.req.valid('json');
  const db = getDb();

  if (newOwnerId === userId) return c.json({ error: 'You cannot transfer ownership to yourself.' }, 400);

  const currentUser = await getUserById(db, userId);
  if (currentUser?.orgId !== orgId || currentUser?.orgRole !== 'org_owner') {
    return c.json({ error: 'Only the org owner can transfer ownership.' }, 403);
  }

  const newOwner = await getUserById(db, newOwnerId);
  if (!newOwner || newOwner.orgId !== orgId) return c.json({ error: 'User not found in this organisation.' }, 404);
  if (newOwner.orgRole !== 'org_admin') return c.json({ error: 'The new owner must currently be an org admin.' }, 400);

  if (!(await transferOrgOwnership(db, orgId, userId, newOwnerId))) {
    return c.json({ error: 'The roles changed while you were transferring. Please try again.' }, 409);
  }
  return c.json({ ok: true });
});

// POST /api/team/invites/:id/resend — resend invite email
teamRoute.post('/invites/:id/resend', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const invite = await getPendingInvite(db, orgId, id);
  if (!invite) return c.json({ error: 'Invite not found' }, 404);

  const now = new Date();
  if (invite.expiresAt < now) return c.json({ error: 'Invite has expired — please create a new one' }, 410);

  const org = await getOrg(db, orgId);
  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  const inviter = await getUserById(db, c.get('userId'));
  const inviteData = await getInviteByToken(db, invite.token);
  const spaceDetails = inviteData?.inviteSpaces ?? [];

  try {
    await sendInviteEmail({
      to: invite.email,
      orgName: org.displayName ?? org.name,
      inviterName: inviter?.name ?? 'Your team',
      spaces: spaceDetails.map((s) => ({ name: s.name, role: s.role })),
      token: invite.token,
      fromEmail: orgFromEmail(org),
      fromProvider: orgFromProvider(org),
      orgId: org.id,
      ...(org.emailFromName && { fromName: org.emailFromName }),
    });
  } catch {
    return c.json({ error: 'Failed to send email' }, 500);
  }

  return c.json({ ok: true });
});

const removalSchema = z.object({
  answers: z.array(
    z
      .object({
        kind: z.enum(['announcement', 'reminder']),
        id: z.string().uuid(),
        action: z.enum(['reassign', 'cancel']),
        toUserId: z.string().uuid().optional(),
      })
      .refine((a) => a.action === 'cancel' || a.toUserId !== undefined, { message: 'Say who takes it over' }),
  ),
});

function removalFailure(c: Context<HonoEnv>, err: unknown) {
  if (err instanceof RemovalError) return c.json({ error: err.message }, err.status);
  throw err;
}

const seatAdminsOnly = requireOrgAdmin('Only an owner or an admin can remove people.');
const personParam = zValidator('param', z.object({ userId: z.string().uuid() }), (result, c) =>
  result.success ? undefined : c.json({ error: 'That person is not in your team.' }, 404),
);

// GET /api/team/members/:userId/removal — what needs an answer before this person can be removed
teamRoute.get('/members/:userId/removal', seatAdminsOnly, personParam, async (c) => {
  try {
    return c.json(await previewRemoval(getDb(), c.get('orgId'), c.req.valid('param').userId));
  } catch (err) {
    return removalFailure(c, err);
  }
});

// POST /api/team/members/:userId/removal — remove a seat at the end of the paid period, once every item has an answer
teamRoute.post(
  '/members/:userId/removal',
  seatAdminsOnly,
  personParam,
  zValidator('json', removalSchema),
  async (c) => {
    try {
      const result = await requestRemoval(getDb(), {
        orgId: c.get('orgId'),
        userId: c.req.valid('param').userId,
        requestedBy: c.get('userId'),
        answers: c.req.valid('json').answers,
        now: new Date(),
      });
      return c.json(result);
    } catch (err) {
      return removalFailure(c, err);
    }
  },
);

// DELETE /api/team/members/:userId/removal — take a waiting removal back
teamRoute.delete('/members/:userId/removal', seatAdminsOnly, personParam, async (c) => {
  try {
    await cancelRemoval(getDb(), c.get('orgId'), c.req.valid('param').userId);
    return c.json({ ok: true });
  } catch (err) {
    return removalFailure(c, err);
  }
});

const resetAdminsOnly = requireOrgAdmin('Only an owner or an admin can reset two-factor sign-in.');

// POST /api/team/members/:userId/two-factor/reset — for a member who lost their device
teamRoute.post('/members/:userId/two-factor/reset', resetAdminsOnly, personParam, async (c) => {
  try {
    await resetTwoFactor(getDb(), getOwnerDb(), {
      orgId: c.get('orgId'),
      actorId: c.get('userId'),
      actorRole: c.get('orgRole'),
      targetUserId: c.req.valid('param').userId,
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof TwoFactorResetError) return c.json({ error: err.message }, err.status);
    throw err;
  }
});
