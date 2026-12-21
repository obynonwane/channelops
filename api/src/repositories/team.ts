import { eq, and, isNull, gt } from 'drizzle-orm';
import { users, baUser, orgs, spaces, orgInvites, orgInviteSpaces, spaceMembers } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listOrgMembers(db: Db, orgId: string) {
  return db.query.users.findMany({
    where: and(eq(users.orgId, orgId), isNull(users.deactivatedAt)),
    columns: {
      id: true,
      name: true,
      email: true,
      orgRole: true,
      createdAt: true,
    },
  });
}

export async function listPendingInvites(db: Db, orgId: string) {
  const now = new Date();
  return db
    .select({
      id: orgInvites.id,
      email: orgInvites.email,
      orgRole: orgInvites.orgRole,
      invitedBy: orgInvites.invitedBy,
      expiresAt: orgInvites.expiresAt,
      createdAt: orgInvites.createdAt,
    })
    .from(orgInvites)
    .where(and(eq(orgInvites.orgId, orgId), isNull(orgInvites.acceptedAt), gt(orgInvites.expiresAt, now)));
}

export async function getInviteByToken(db: Db, token: string) {
  const invite = await db.query.orgInvites.findFirst({
    where: eq(orgInvites.token, token),
  });
  if (!invite) return null;

  const inviteSpaces = await db
    .select({
      spaceId: orgInviteSpaces.spaceId,
      role: orgInviteSpaces.role,
      name: spaces.name,
    })
    .from(orgInviteSpaces)
    .innerJoin(spaces, eq(orgInviteSpaces.spaceId, spaces.id))
    .where(eq(orgInviteSpaces.inviteId, invite.id));

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, invite.orgId) });
  const inviter = await db.query.users.findFirst({
    where: eq(users.id, invite.invitedBy),
    columns: { name: true },
  });

  return { invite, inviteSpaces, org, inviter };
}

export async function createInvite(
  db: Db,
  data: {
    orgId: string;
    email: string;
    orgRole: string | null;
    invitedBy: string;
    token: string;
    spaceAssignments: Array<{ spaceId: string; role: string }>;
  },
) {
  return db.transaction(async (tx) => {
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const [invite] = await tx
      .insert(orgInvites)
      .values({
        orgId: data.orgId,
        email: data.email,
        orgRole: data.orgRole,
        invitedBy: data.invitedBy,
        token: data.token,
        expiresAt,
      })
      .returning();

    if (!invite) throw new Error('failed to create invite');

    if (data.spaceAssignments.length > 0) {
      await tx.insert(orgInviteSpaces).values(
        data.spaceAssignments.map((sa) => ({
          inviteId: invite.id,
          spaceId: sa.spaceId,
          role: sa.role,
        })),
      );
    }

    return invite;
  });
}

export async function revokeInvite(db: Db, inviteId: string, orgId: string) {
  await db.delete(orgInvites).where(and(eq(orgInvites.id, inviteId), eq(orgInvites.orgId, orgId)));
}

export async function acceptInvite(
  db: Db,
  data: {
    inviteId: string;
    userId: string;
    spaceAssignments: Array<{ spaceId: string; role: string }>;
  },
) {
  await db.transaction(async (tx) => {
    const [accepted] = await tx
      .update(orgInvites)
      .set({ acceptedAt: new Date() })
      .where(eq(orgInvites.id, data.inviteId))
      .returning({ invitedBy: orgInvites.invitedBy });

    for (const sa of data.spaceAssignments) {
      await tx
        .insert(spaceMembers)
        .values({
          spaceId: sa.spaceId,
          userId: data.userId,
          role: sa.role,
          addedBy: accepted?.invitedBy ?? data.userId,
        })
        .onConflictDoNothing();
    }
  });
}

/**
 * Cross-organisation: the sign-in account for an email address. Accounts are global; the invite flow uses this to tell
 * a new person from one who already has an account.
 */
export async function findAuthUserByEmailAcrossOrgs(db: Db, email: string) {
  return db.query.baUser.findFirst({ where: eq(baUser.email, email) });
}

export async function createAppUser(
  db: Db,
  data: Pick<typeof users.$inferInsert, 'id' | 'email' | 'name' | 'firstName' | 'lastName' | 'orgId' | 'orgRole'>,
) {
  await db.insert(users).values(data);
}

export async function declineInvite(db: Db, inviteId: string, reason: string | null) {
  await db.update(orgInvites).set({ declinedAt: new Date(), declineReason: reason }).where(eq(orgInvites.id, inviteId));
}

/** An invite in the organisation that has not been accepted yet. */
export async function getPendingInvite(db: Db, orgId: string, id: string) {
  return db.query.orgInvites.findFirst({
    where: (t, { eq: equals, and: both, isNull: isEmpty }) =>
      both(equals(t.id, id), equals(t.orgId, orgId), isEmpty(t.acceptedAt)),
  });
}
