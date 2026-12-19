/**
 * The first-run sign-in token (bootstrap: true) stops working as soon as an admin has set a password, and lasts one hour at most.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const anyActiveAdminExists = vi.hoisted(() => vi.fn());
vi.mock('../repositories/admin/admin-accounts.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../repositories/admin/admin-accounts.js')>()),
  anyActiveAdminExists,
}));

import { app } from '../app.js';

const get = (bearer: string) =>
  app.fetch(new Request('http://localhost/admin/orgs', { headers: { Authorization: `Bearer ${bearer}` } }));

beforeAll(() => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
});
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => anyActiveAdminExists.mockReset());

describe('first-run token', () => {
  it('works while no admin has set a password', async () => {
    anyActiveAdminExists.mockResolvedValue(false);
    expect((await get(adminSessionToken('superadmin', { bootstrap: true }))).status).toBe(200);
  });

  it('is refused once an admin has set a password', async () => {
    anyActiveAdminExists.mockResolvedValue(true);
    const res = await get(adminSessionToken('superadmin', { bootstrap: true }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'The first-run sign-in has ended. Sign in with your email.' });
  });

  it('is refused after one hour even while no admin has set a password', async () => {
    anyActiveAdminExists.mockResolvedValue(false);
    const old = adminSessionToken('superadmin', { bootstrap: true, iat: Date.now() - 61 * 60 * 1000 });
    expect((await get(old)).status).toBe(401);
  });

  it('does not affect a signed-in staff member', async () => {
    anyActiveAdminExists.mockResolvedValue(true);
    expect((await get(adminSessionToken('superadmin', { email: 'staff@example.test' }))).status).toBe(200);
    expect(anyActiveAdminExists).not.toHaveBeenCalled();
  });
});
