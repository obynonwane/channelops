/**
 * The first-run admin password works until one admin has set a password. A pending invite does not count: if its email never
 * arrives nobody could sign in. Runs in a transaction that is rolled back, with the existing admins deactivated inside it.
 */
import { describe, it, expect } from 'vitest';
import { isNull } from 'drizzle-orm';
import { getDb } from '../database.js';
import { adminUsers } from '../db/index.js';
import { anyActiveAdminExists } from '../repositories/admin/admin-accounts.js';

class Rollback extends Error {}
type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

async function withNoAdmins(body: (tx: Tx) => Promise<void>): Promise<void> {
  await getDb()
    .transaction(async (tx) => {
      await tx.update(adminUsers).set({ deactivatedAt: new Date() }).where(isNull(adminUsers.deactivatedAt));
      await body(tx);
      throw new Rollback();
    })
    .catch((err: unknown) => {
      if (!(err instanceof Rollback)) throw err;
    });
}

const invite = (email: string, over: Partial<typeof adminUsers.$inferInsert> = {}) => ({
  email,
  name: 'Test',
  role: 'super_admin' as const,
  ...over,
});

describe('anyActiveAdminExists', () => {
  it('is false with no admins', async () => {
    await withNoAdmins(async (tx) => {
      expect(await anyActiveAdminExists(tx)).toBe(false);
    });
  });

  it('is false while the only admin is an invite that has not set a password', async () => {
    await withNoAdmins(async (tx) => {
      await tx.insert(adminUsers).values(invite('pending@bootstrap-status.test', { inviteToken: 'hash' }));
      expect(await anyActiveAdminExists(tx)).toBe(false);
    });
  });

  it('is true once an admin has set a password', async () => {
    await withNoAdmins(async (tx) => {
      await tx.insert(adminUsers).values(invite('ready@bootstrap-status.test', { passwordHash: 'x' }));
      expect(await anyActiveAdminExists(tx)).toBe(true);
    });
  });

  it('is false when the only admin with a password is deactivated', async () => {
    await withNoAdmins(async (tx) => {
      await tx
        .insert(adminUsers)
        .values(invite('gone@bootstrap-status.test', { passwordHash: 'x', deactivatedAt: new Date() }));
      expect(await anyActiveAdminExists(tx)).toBe(false);
    });
  });
});
