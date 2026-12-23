import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgInviteSpaces, orgInvites, spaceMembers, spaces } from '../db/index.js';
import { acceptInvite, createInvite } from '../repositories/team.js';
import { listAdderNames } from '../repositories/space-join-requests.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let operator: TestMember;
let outsider: TestMember;
let closedSpace = '';
let foreign: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('people');
  foreign = await signUpTestOrg('people-foreign');
  operator = await addTestMember(org, 'people-operator', 'space_operator');
  outsider = await addTestMember(org, 'people-outsider', 'space_viewer');
  await getDb().delete(spaceMembers).where(eq(spaceMembers.userId, outsider.userId));
  const [closed] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Closed', createdBy: org.userId, openToJoin: false })
    .returning();
  closedSpace = closed!.id;
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: closedSpace, userId: org.userId, role: 'space_admin', addedBy: org.userId });
});

afterAll(async () => {
  await getDb().delete(spaceMembers).where(eq(spaceMembers.spaceId, closedSpace));
  await getDb().delete(spaces).where(eq(spaces.id, closedSpace));
  await operator.remove();
  await outsider.remove();
  await removeTestOrg(foreign);
  await removeTestOrg(org);
});

type People = { people: { name: string; role: string; email?: string }[] };

describe('who is in a Space', () => {
  it('lists names and roles, never email addresses, to a member', async () => {
    const res = await operator.call('GET', `/api/spaces/${org.spaceId}/people`);
    expect(res.status).toBe(200);
    const { people } = (await res.json()) as People;
    expect(people.map((p) => p.role)).toEqual(expect.arrayContaining(['space_admin', 'space_operator']));
    expect(people.every((p) => p.email === undefined)).toBe(true);
    expect(JSON.stringify(people)).not.toContain('@');
  });

  it('shows the same to a person who is not in the Space', async () => {
    const res = await outsider.call('GET', `/api/spaces/${closedSpace}/people`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as People).people).toHaveLength(1);
  });

  it('answers not found for another company', async () => {
    expect((await foreign.call('GET', `/api/spaces/${org.spaceId}/people`)).status).toBe(404);
  });
});

describe('the Spaces directory', () => {
  it('names the admins, counts the people and shows the caller their own request', async () => {
    const res = await outsider.call('GET', '/api/spaces/directory');
    const { spaces: list } = (await res.json()) as {
      spaces: { id: string; admins: string[]; memberCount: number; myRequest: unknown }[];
    };
    const closed = list.find((s) => s.id === closedSpace);
    expect(closed?.memberCount).toBe(1);
    expect(closed?.admins).toHaveLength(1);
    expect(closed?.myRequest).toBeNull();
  });

  it('names who added the caller to a Space, and nobody for a Space they made themselves', async () => {
    const asOperator = await operator.call('GET', '/api/spaces/directory');
    const mine = ((await asOperator.json()) as { spaces: { id: string; addedByName: string | null }[] }).spaces;
    expect(mine.find((x) => x.id === org.spaceId)?.addedByName).toBe('people');
    const asOwner = await org.call('GET', '/api/spaces/directory');
    const owners = ((await asOwner.json()) as { spaces: { id: string; addedByName: string | null }[] }).spaces;
    expect(owners.find((x) => x.id === closedSpace)?.addedByName).toBeNull();
  });

  it('names the person who sent an organisation invite, once the invite is accepted', async () => {
    const db = getDb();
    const invitee = await addTestMember(org, 'people-invitee', 'space_viewer');
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, invitee.userId));
    const invite = await createInvite(db, {
      orgId: org.orgId,
      email: 'invitee-people@example.com',
      orgRole: null,
      invitedBy: org.userId,
      token: `tok-${Date.now()}`,
      spaceAssignments: [{ spaceId: org.spaceId, role: 'space_operator' }],
    });
    await acceptInvite(db, {
      inviteId: invite.id,
      userId: invitee.userId,
      spaceAssignments: [{ spaceId: org.spaceId, role: 'space_operator' }],
    });
    try {
      const names = await listAdderNames(db, org.orgId, invitee.userId, [org.spaceId]);
      expect(names.get(org.spaceId)).toBe('people');
    } finally {
      await db.delete(orgInviteSpaces).where(eq(orgInviteSpaces.inviteId, invite.id));
      await db.delete(orgInvites).where(eq(orgInvites.id, invite.id));
      await invitee.remove();
    }
  });
});
