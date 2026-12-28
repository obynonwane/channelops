/** The staff line that shows whether an organisation's email sending is healthy. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const get = (path: string, key?: string) =>
  app.fetch(new Request(`http://localhost${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }));

beforeAll(() => vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET));
let created: TestOrg | undefined;
afterAll(async () => {
  if (created) await removeTestOrg(created);
  vi.unstubAllEnvs();
});

describe('GET /admin/orgs/:id/email-sending', () => {
  const unknown = '00000000-0000-4000-8000-000000000000';

  it('needs a staff login', async () => {
    expect((await get(`/admin/orgs/${unknown}/email-sending`)).status).toBe(401);
  });

  it('answers 404 for an organisation that does not exist', async () => {
    const res = await get(`/admin/orgs/${unknown}/email-sending`, adminSessionToken('admin'));
    expect(res.status).toBe(404);
  });

  it('says not used for an organisation that sends no mail through SES', async () => {
    const org = (created = await signUpTestOrg('email-sending'));
    const res = await get(`/admin/orgs/${org.orgId}/email-sending`, adminSessionToken('admin'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'unused' });
  });

  it('refuses an id that is not an id', async () => {
    const res = await get('/admin/orgs/not-an-id/email-sending', adminSessionToken('admin'));
    expect(res.status).toBe(400);
  });
});
