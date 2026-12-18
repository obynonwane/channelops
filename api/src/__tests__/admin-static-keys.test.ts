/**
 * The admin API accepts signed staff session tokens only. A static key in the environment no longer opens it.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const get = (path: string, bearer?: string) =>
  app.fetch(new Request(`http://localhost${path}`, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }));

beforeAll(() => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  vi.stubEnv('ADMIN_API_KEY', 'static-admin-key');
  vi.stubEnv('SUPER_ADMIN_API_KEY', 'static-super-key');
});
afterAll(() => vi.unstubAllEnvs());

describe('admin API sign-in', () => {
  it('refuses a request with no token', async () => {
    expect((await get('/admin/orgs')).status).toBe(401);
  });

  it('refuses a static key even when it is set in the environment', async () => {
    expect((await get('/admin/orgs', 'static-admin-key')).status).toBe(401);
    expect((await get('/admin/orgs', 'static-super-key')).status).toBe(401);
  });

  it('refuses a token signed with another secret and an expired token', async () => {
    const good = adminSessionToken('admin');
    const [data] = good.split('.');
    expect((await get('/admin/orgs', `${data}.forged`)).status).toBe(401);
    const expired = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() - 1000 })).toString('base64url');
    expect((await get('/admin/orgs', `${expired}.x`)).status).toBe(401);
  });

  it('accepts a signed staff session token', async () => {
    expect((await get('/admin/orgs', adminSessionToken('admin'))).status).toBe(200);
  });
});
