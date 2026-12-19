/**
 * A signed-out or revoked staff session stops working everywhere a staff token is accepted: the /admin routes,
 * the blog admin routes and the managed-bot admin routes.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const findAdminSessionByJti = vi.hoisted(() => vi.fn());
vi.mock('../repositories/admin/admin-accounts.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../repositories/admin/admin-accounts.js')>()),
  findAdminSessionByJti,
  touchAdminSessionByJti: vi.fn().mockResolvedValue(undefined),
}));

import { app } from '../app.js';
import { verifyAdminSession } from '../routes/admin.js';

const token = () => adminSessionToken('superadmin', { email: 'staff@example.test', jti: 'session-1' });

beforeAll(() => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
});
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => findAdminSessionByJti.mockReset());

describe('verifyAdminSession', () => {
  it('refuses a token whose session was revoked', async () => {
    findAdminSessionByJti.mockResolvedValue({ id: 's1', revokedAt: new Date() });
    expect(await verifyAdminSession(token())).toBeNull();
  });

  it('accepts a token whose session is live', async () => {
    findAdminSessionByJti.mockResolvedValue({ id: 's1', revokedAt: null });
    expect(await verifyAdminSession(token())).toMatchObject({ role: 'superadmin' });
  });

  it('accepts a token with no session record', async () => {
    findAdminSessionByJti.mockResolvedValue(undefined);
    expect(await verifyAdminSession(token())).not.toBeNull();
  });
});

describe('a revoked session on the staff routes', () => {
  beforeEach(() => findAdminSessionByJti.mockResolvedValue({ id: 's1', revokedAt: new Date() }));

  it('is refused on the blog admin routes', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/blog/admin/posts', { headers: { 'x-admin-token': token() } }),
    );
    expect(res.status).toBe(401);
  });

  it('is refused on the managed-bot admin routes', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/managed-bots/admin/requests', { headers: { 'x-admin-token': token() } }),
    );
    expect(res.status).toBe(401);
  });

  it('is refused, not a server error, when the session lookup fails', async () => {
    findAdminSessionByJti.mockRejectedValue(new Error('database unavailable'));
    const res = await app.fetch(
      new Request('http://localhost/api/blog/admin/posts', { headers: { 'x-admin-token': token() } }),
    );
    expect(res.status).toBe(401);
  });

  it('is refused on the /admin routes', async () => {
    const res = await app.fetch(
      new Request('http://localhost/admin/orgs', { headers: { Authorization: `Bearer ${token()}` } }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Session has been revoked' });
  });
});
