import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getUserById } from '../repositories/users.js';
import {
  acceptInvite,
  createAppUser,
  declineInvite,
  findAuthUserByEmailAcrossOrgs,
  getInviteByToken,
} from '../repositories/team.js';
import { getAuth, markInviteAccept } from '../auth.js';
import { startSeatAllowance } from '../services/allowance.js';

export const inviteRoute = new Hono();

// GET /api/invite/:token — public, get invite details for the accept page
inviteRoute.get('/:token', async (c) => {
  const token = c.req.param('token');
  const db = getDb();
  const result = await getInviteByToken(db, token);

  if (!result) return c.json({ error: 'Invite not found or has already been used' }, 404);

  const { invite, inviteSpaces, org, inviter } = result;

  if (!org) return c.json({ error: 'Organisation not found' }, 404);
  if (invite.acceptedAt) return c.json({ error: 'This invite has already been accepted' }, 410);
  if (invite.expiresAt < new Date()) return c.json({ error: 'This invite has expired' }, 410);

  return c.json({
    invite: {
      id: invite.id,
      email: invite.email,
      orgRole: invite.orgRole,
      expiresAt: invite.expiresAt,
    },
    org: { name: org.displayName ?? org.name },
    inviter: { name: inviter?.name ?? 'Someone on the team' },
    spaces: inviteSpaces,
  });
});

const acceptSchema = z
  .object({
    firstName: z.string().trim().max(100).optional(),
    lastName: z.string().trim().max(100).optional(),
    name: z.string().trim().max(200).optional(),
    password: z.string().min(8),
  })
  .transform(({ firstName = '', lastName = '', name = '', password }) => {
    const joined = `${firstName} ${lastName}`.trim();
    return { firstName, lastName, name: joined || name, password };
  })
  .refine((body) => body.name.length > 0, { path: ['name'], message: 'Enter your name' });

// POST /api/invite/:token/accept — create account + join org
inviteRoute.post('/:token/accept', zValidator('json', acceptSchema), async (c) => {
  const token = c.req.param('token');
  const { name, firstName, lastName, password } = c.req.valid('json');
  const db = getDb();

  const result = await getInviteByToken(db, token);
  if (!result) return c.json({ error: 'Invite not found or has already been used' }, 404);

  const { invite, inviteSpaces, org } = result;
  if (!org) return c.json({ error: 'Organisation not found' }, 404);
  if (invite.acceptedAt) return c.json({ error: 'This invite has already been accepted' }, 410);
  if (invite.expiresAt < new Date()) return c.json({ error: 'This invite has expired' }, 410);

  // Check if BA user already exists for this email
  const existingBaUser = await findAuthUserByEmailAcrossOrgs(db, invite.email);
  let userId: string;

  if (existingBaUser) {
    userId = existingBaUser.id;

    // Check their app user record
    const existingUser = await getUserById(db, existingBaUser.id);
    if (existingUser && existingUser.orgId !== invite.orgId) {
      return c.json({ error: 'This email already belongs to another workspace. Contact support to transfer.' }, 409);
    }

    // If app user doesn't exist yet (edge case), create it
    if (!existingUser) {
      await createAppUser(db, {
        id: existingBaUser.id,
        email: invite.email,
        name: existingBaUser.name,
        orgId: invite.orgId,
        orgRole: invite.orgRole ?? null,
      });
    }
  } else {
    // New user — signal the hook to skip org bootstrap, then sign up via BA
    markInviteAccept(invite.email);

    const auth = getAuth();
    try {
      await auth.api.signUpEmail({
        body: { name, firstName, lastName, email: invite.email, password },
      });
    } catch (err) {
      return c.json({ error: String(err) }, 400);
    }

    // Get the newly created BA user
    const newBaUser = await findAuthUserByEmailAcrossOrgs(db, invite.email);
    if (!newBaUser) return c.json({ error: 'Account creation failed' }, 500);

    userId = newBaUser.id;

    // Create the app user record (hook was skipped, so we do it here)
    await createAppUser(db, {
      id: userId,
      email: invite.email,
      name,
      firstName,
      lastName,
      orgId: invite.orgId,
      orgRole: invite.orgRole ?? null,
    });
  }

  // Add space memberships + mark invite accepted
  await acceptInvite(db, {
    inviteId: invite.id,
    userId,
    spaceAssignments: inviteSpaces,
  });
  await startSeatAllowance(db, invite.orgId, userId);

  return c.json({ ok: true });
});

// POST /api/invite/:token/decline — partner declines team invite
inviteRoute.post(
  '/:token/decline',
  zValidator('json', z.object({ reason: z.string().max(500).optional() })),
  async (c) => {
    const token = c.req.param('token');
    const { reason } = c.req.valid('json');
    const db = getDb();

    const result = await getInviteByToken(db, token);
    if (!result) return c.json({ error: 'Invite not found or has already been used' }, 404);

    const { invite } = result;
    if (invite.acceptedAt) return c.json({ error: 'This invite has already been accepted' }, 410);
    if (invite.declinedAt) return c.json({ error: 'This invite has already been declined' }, 410);
    if (invite.expiresAt < new Date()) return c.json({ error: 'This invite has expired' }, 410);

    try {
      await declineInvite(db, invite.id, reason ?? null);
      return c.json({ ok: true });
    } catch {
      return c.json({ error: 'Failed to record decline' }, 500);
    }
  },
);
