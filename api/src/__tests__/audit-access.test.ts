/** Who may read the audit log: the whole log for Org Owners and Org Admins; one Space's log for its Space Admin. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog, spaces, users } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let owner: TestOrg;
let spaceB = '';
let spaceAdmin: TestMember;
let orgAdmin: TestMember;
let hop = 0;
const fresh = () => ({ 'x-forwarded-for': `10.8.0.${hop++ % 250}` });

beforeAll(async () => {
  owner = await signUpTestOrg('audit-access');
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Other', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  spaceAdmin = await addTestMember(owner, 'audit-space-admin', 'space_admin');
  orgAdmin = await addTestMember(owner, 'audit-org-admin', 'space_viewer');
  await getDb().update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, orgAdmin.userId));
}, 120_000);

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await spaceAdmin.remove();
  await orgAdmin.remove();
  await removeTestOrg(owner);
});

describe('GET /api/audit', () => {
  it('gives a Space Admin the log of their own Space', async () => {
    expect((await spaceAdmin.call('GET', `/api/audit?spaceId=${owner.spaceId}`, undefined, fresh())).status).toBe(200);
  });
  it('refuses a Space Admin the whole log and the log of another Space', async () => {
    expect((await spaceAdmin.call('GET', '/api/audit', undefined, fresh())).status).toBe(403);
    expect((await spaceAdmin.call('GET', `/api/audit?spaceId=${spaceB}`, undefined, fresh())).status).toBe(403);
  });
  it('gives an Org Admin the whole log, the export and the API keys', async () => {
    for (const path of ['/api/audit', '/api/export', '/api/api-keys', '/api/legal-holds']) {
      expect((await orgAdmin.call('GET', path, undefined, fresh())).status, path).toBe(200);
    }
  });
});

describe('settings that only an Org Owner or Org Admin may manage', () => {
  it('refuses a Space Admin who has no organisation role', async () => {
    for (const path of ['/api/scheduled-reports', '/api/routing-rules', '/api/agent-triggers', '/api/sla/configs']) {
      expect((await spaceAdmin.call('GET', path, undefined, fresh())).status, path).toBe(403);
      expect((await orgAdmin.call('GET', path, undefined, fresh())).status, path).toBe(200);
    }
  });
});
