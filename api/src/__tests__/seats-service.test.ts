import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import { countSeats } from '../services/seats.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let member: TestMember;

beforeAll(async () => {
  org = await signUpTestOrg('seats-service');
  member = await addTestMember(org, 'seats-service-member', 'space_operator');
});

afterAll(async () => {
  await member.remove();
  await removeTestOrg(org);
});

describe('countSeats', () => {
  it('counts every person with a login', async () => {
    expect(await countSeats(db, org.orgId)).toBe(2);
  });

  it('does not count a deactivated person', async () => {
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, member.userId));
    expect(await countSeats(db, org.orgId)).toBe(1);
  });

  it('counts only the organisation asked about', async () => {
    const other = await signUpTestOrg('seats-service-other');
    expect(await countSeats(db, other.orgId)).toBe(1);
    expect(await countSeats(db, org.orgId)).toBe(1);
    await removeTestOrg(other);
  });
});
