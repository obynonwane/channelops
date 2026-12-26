/** An event the ChannelOps team made has no user, and the organisation's Audit log still lists it. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog } from '../db/index.js';
import { logActivity } from '../services/activity.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Entry = { action: string; actorId: string | null; actorName: string | null; metadata: { reason?: string } | null };

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('audit-team-actor');
  await logActivity(getDb(), {
    orgId: org.orgId,
    actorId: null,
    action: 'managed_request.rejected',
    targetType: 'managed_bot_request',
    targetId: 'req-1',
    metadata: { reason: 'Name is taken' },
  });
}, 60_000);

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/audit', () => {
  it('lists an entry the team made, with no user', async () => {
    const res = await org.call('GET', '/api/audit?limit=50');
    const { entries } = (await res.json()) as { entries: Entry[] };
    const team = entries.find((e) => e.action === 'managed_request.rejected');
    expect(team).toMatchObject({ actorId: null, actorName: null, metadata: { reason: 'Name is taken' } });
  });
});
