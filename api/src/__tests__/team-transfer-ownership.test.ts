import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let owner: TestOrg;
let admin: TestMember;

const roleOf = async (userId: string) =>
  (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgRole ?? null;

beforeAll(async () => {
  owner = await signUpTestOrg('transfer-owner');
  admin = await addTestMember(owner, 'transfer-admin', 'space_admin');
  await getDb().update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, admin.userId));
});

afterAll(async () => {
  await admin.remove();
  await removeTestOrg(owner);
});

describe('POST /api/team/transfer-ownership', () => {
  it('leaves the organisation with its owner when the second role change fails', async () => {
    const db = getDb();
    const suffix = admin.userId.replace(/-/g, '');
    const fn = `test_block_owner_${suffix}`;
    await db.execute(
      sql.raw(
        `CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'blocked for test'; END $$ LANGUAGE plpgsql`,
      ),
    );
    await db.execute(
      sql.raw(
        `CREATE TRIGGER ${fn} BEFORE UPDATE ON users FOR EACH ROW WHEN (NEW.id = '${admin.userId}' AND NEW.org_role = 'org_owner') EXECUTE FUNCTION ${fn}()`,
      ),
    );
    try {
      const res = await owner.call('POST', '/api/team/transfer-ownership', { newOwnerId: admin.userId });
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect(await roleOf(owner.userId)).toBe('org_owner');
      expect(await roleOf(admin.userId)).toBe('org_admin');
    } finally {
      await db.execute(sql.raw(`DROP TRIGGER ${fn} ON users`));
      await db.execute(sql.raw(`DROP FUNCTION ${fn}()`));
    }
  });

  it('makes the admin the owner and the owner an admin', async () => {
    const res = await owner.call('POST', '/api/team/transfer-ownership', { newOwnerId: admin.userId });
    expect(res.status).toBe(200);
    expect(await roleOf(admin.userId)).toBe('org_owner');
    expect(await roleOf(owner.userId)).toBe('org_admin');
  });
});
