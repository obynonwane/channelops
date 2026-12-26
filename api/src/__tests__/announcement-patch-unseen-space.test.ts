/**
 * Editing an announcement in a Space the caller cannot see answers the same as an unknown id, whether it is a draft or
 * already sent. Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let operator: TestMember;
let draftInA: string;
let draftInB: string;
let sentInB: string;

const idOf = async (res: Response) => {
  const id = ((await res.json()) as { announcement?: { id: string } }).announcement?.id;
  if (!res.ok || !id) throw new Error(`setup failed: announcement not created (${res.status})`);
  return id;
};

beforeAll(async () => {
  owner = await signUpTestOrg('patch-unseen');
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  const spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  operator = await addTestMember(owner, 'patch-unseen-op', 'space_operator');
  const create = (spaceId: string, title: string) =>
    owner.call('POST', '/api/announcements', { spaceId, title, source: 'x' });
  draftInA = await idOf(await create(owner.spaceId, 'In A'));
  draftInB = await idOf(await create(spaceB, 'Draft in B'));
  sentInB = await idOf(await create(spaceB, 'Sent in B'));
  await getDb().update(announcements).set({ status: 'sent' }).where(eq(announcements.id, sentInB));
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await operator.remove();
  await removeTestOrg(owner);
});

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('PATCH /api/announcements/:id', () => {
  it('answers an unknown id with 404', async () => {
    expect((await operator.call('PATCH', `/api/announcements/${UNKNOWN}`, { title: 'x' })).status).toBe(404);
  });

  it('answers a draft in a Space the caller cannot see the same as an unknown id, and leaves it unchanged', async () => {
    const unknown = await operator.call('PATCH', `/api/announcements/${UNKNOWN}`, { title: 'x' });
    const hidden = await operator.call('PATCH', `/api/announcements/${draftInB}`, { title: 'x' });
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toEqual(await unknown.json());
    const row = await getDb().query.announcements.findFirst({ where: eq(announcements.id, draftInB) });
    expect(row?.title).toBe('Draft in B');
  });

  it('answers a sent announcement in a Space the caller cannot see the same as an unknown id', async () => {
    const unknown = await operator.call('PATCH', `/api/announcements/${UNKNOWN}`, { title: 'x' });
    const hidden = await operator.call('PATCH', `/api/announcements/${sentInB}`, { title: 'x' });
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toEqual(await unknown.json());
  });

  it('still lets an operator edit a draft in their own Space', async () => {
    expect((await operator.call('PATCH', `/api/announcements/${draftInA}`, { title: 'Edited' })).status).toBe(200);
  });
});
