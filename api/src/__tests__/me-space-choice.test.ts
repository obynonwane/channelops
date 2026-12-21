import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaceMembers, spaces, users } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let member: TestMember;
let otherSpace = '';

beforeAll(async () => {
  org = await signUpTestOrg('space-choice');
  const [other] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Elsewhere', createdBy: org.userId })
    .returning();
  otherSpace = other!.id;
  member = await addTestMember(org, 'space-choice-member', 'space_operator');
});

afterAll(async () => {
  await member.remove();
  await getDb().delete(spaceMembers).where(eq(spaceMembers.spaceId, otherSpace));
  await getDb().delete(spaces).where(eq(spaces.id, otherSpace));
  await removeTestOrg(org);
});

const me = async (who: { call: TestOrg['call'] }) =>
  (await (await who.call('GET', '/api/me')).json()) as { spaceChosen: boolean };

describe('choosing a Space on first sign-in', () => {
  it('a new person has not chosen yet', async () => {
    expect((await me(org)).spaceChosen).toBe(false);
  });

  it('refuses a Space the person is not in', async () => {
    expect((await member.call('POST', '/api/me/space-choice', { spaceId: otherSpace })).status).toBe(404);
    expect((await me(member)).spaceChosen).toBe(false);
  });

  it('records the choice for a Space the person is in', async () => {
    const res = await member.call('POST', '/api/me/space-choice', { spaceId: org.spaceId });
    expect(res.status).toBe(200);
    expect((await me(member)).spaceChosen).toBe(true);
    const row = await getDb().query.users.findFirst({ where: eq(users.id, member.userId) });
    expect(row?.spaceChosenAt).toBeInstanceOf(Date);
  });

  it('asks again when the person has no active Space', async () => {
    await getDb()
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.userId, member.userId), eq(spaceMembers.spaceId, org.spaceId)));
    expect((await me(member)).spaceChosen).toBe(false);
  });

  it('never asks a person created before the column existed', async () => {
    await getDb().update(users).set({ spaceChosenAt: new Date() }).where(eq(users.id, org.userId));
    expect((await me(org)).spaceChosen).toBe(true);
  });
});
