/** The staff line that shows whether an organisation's email sending is healthy. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';

const get = (path: string, key?: string) =>
  app.fetch(new Request(`http://localhost${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }));

beforeAll(() => vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET));
afterAll(() => vi.unstubAllEnvs());

describe('GET /admin/orgs/:id/email-sending', () => {
  const unknown = '00000000-0000-4000-8000-000000000000';

  it('needs a staff login', async () => {
    expect((await get(`/admin/orgs/${unknown}/email-sending`)).status).toBe(401);
  });

  it('answers 404 for an organisation that does not exist', async () => {
    const res = await get(`/admin/orgs/${unknown}/email-sending`, adminSessionToken('admin'));
    expect(res.status).toBe(404);
  });

  it('refuses an id that is not an id', async () => {
    const res = await get('/admin/orgs/not-an-id/email-sending', adminSessionToken('admin'));
    expect(res.status).toBe(400);
  });
});
