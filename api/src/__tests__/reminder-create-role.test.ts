/** Who may create a reminder in a Space (ADR 0028, SAAS_PRD.md section 16.3). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { auditLog, channelSpaceAssignments, platformConnections, reminderConfigs, spaces } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import {
  addTestMember,
  removeTestOrg,
  signUpTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

const queueAdd = vi.hoisted(() => vi.fn().mockResolvedValue({ id: 'job-1' }));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: queueAdd, removeRepeatable: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let channelId = '';
let hiddenSpaceId = '';
const members: Record<string, TestMember> = {};

const remind = (call: TestOrg['call'], spaceId: string) =>
  call('POST', '/api/reminders', { spaceId, title: 'Confirm', message: 'Please confirm', channelIds: [channelId] });

beforeAll(async () => {
  org = await signUpTestOrg('rem-create-role');
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const row = await upsertChannel(
    getDb(),
    { orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'C1', name: 'C1', env: 'live' },
    { audienceIds: [await testAudienceId(org.orgId, 'Everyone')] },
  );
  channelId = row.id;
  await getDb().insert(channelSpaceAssignments).values({ channelId, spaceId: org.spaceId, assignedBy: org.userId });
  const [hidden] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Hidden team', createdBy: org.userId })
    .returning({ id: spaces.id });
  hiddenSpaceId = hidden!.id;
  for (const role of ['space_operator', 'space_admin', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `rem-create-role-${role}`, role);
  }
}, 120_000);

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await getDb().delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.channelId, channelId));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe('POST /api/reminders', () => {
  const reminderCount = async () =>
    (await getDb().select({ id: reminderConfigs.id }).from(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId)))
      .length;

  it.each(['space_viewer', 'space_drafter'] as const)('refuses a %s of the Space and creates nothing', async (role) => {
    queueAdd.mockClear();
    expect((await remind(members[role]!.call, org.spaceId)).status).toBe(403);
    expect(await reminderCount()).toBe(0);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('answers not found for a Space the caller cannot see, and creates nothing', async () => {
    queueAdd.mockClear();
    expect((await remind(members['space_operator']!.call, hiddenSpaceId)).status).toBe(404);
    expect(await reminderCount()).toBe(0);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('lets an Operator of the Space and the Org Owner create one', async () => {
    const o = await remind(members['space_operator']!.call, org.spaceId);
    expect(o.status).toBe(201);
    const r = await remind(org.call, org.spaceId);
    expect(r.status).toBe(201);
  });
});
