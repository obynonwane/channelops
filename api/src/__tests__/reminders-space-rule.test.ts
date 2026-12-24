/**
 * A reminder in a Space the caller cannot see answers "not found" on every id route, and a Space Viewer cannot change one
 * in their own Space (ADR 0028). Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { eq } from 'drizzle-orm';
import { auditLog, reminderConfigs, spaces } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: {
    add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }),
    removeRepeatable: vi.fn().mockResolvedValue(undefined),
  },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let viewer: TestMember;
let operator: TestMember;
let hiddenId = '';
let sharedId = '';

async function reminderIn(spaceId: string, title: string): Promise<string> {
  const [row] = await getDb()
    .insert(reminderConfigs)
    .values({ orgId: org.orgId, spaceId, createdBy: org.userId, title, message: 'm' })
    .returning({ id: reminderConfigs.id });
  return row!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('rem-space-rule');
  viewer = await addTestMember(org, 'rem-space-rule-viewer', 'space_viewer');
  operator = await addTestMember(org, 'rem-space-rule-operator', 'space_operator');
  const [second] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Hidden team', createdBy: org.userId })
    .returning({ id: spaces.id });
  hiddenId = await reminderIn(second!.id, 'Hidden reminder');
  sharedId = await reminderIn(org.spaceId, 'Shared reminder');
}, 60_000);

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await viewer.remove();
  await operator.remove();
  await removeTestOrg(org);
}, 60_000);

describe('a reminder in a Space the caller cannot see', () => {
  it('is not found when read', async () => {
    expect((await viewer.call('GET', `/api/reminders/${hiddenId}`)).status).toBe(404);
  });

  it.each(['pause', 'resume', 'end'])('is not found when asked to %s', async (action) => {
    expect((await viewer.call('POST', `/api/reminders/${hiddenId}/${action}`)).status).toBe(404);
  });

  it('is not found when edited or when a target is marked confirmed', async () => {
    expect((await operator.call('PATCH', `/api/reminders/${hiddenId}`, { title: 'x' })).status).toBe(404);
    const ack = await operator.call('POST', `/api/reminders/${hiddenId}/targets/${org.userId}/ack`);
    expect(ack.status).toBe(404);
  });

  it('is still readable and changeable by the Org Owner', async () => {
    expect((await org.call('GET', `/api/reminders/${hiddenId}`)).status).toBe(200);
    expect((await org.call('POST', `/api/reminders/${hiddenId}/pause`)).status).toBe(200);
  });
});

describe("a reminder in the caller's own Space", () => {
  it('can be read by a Viewer but not changed', async () => {
    expect((await viewer.call('GET', `/api/reminders/${sharedId}`)).status).toBe(200);
    expect((await viewer.call('POST', `/api/reminders/${sharedId}/pause`)).status).toBe(403);
    expect((await viewer.call('POST', `/api/reminders/${sharedId}/targets/${org.userId}/ack`)).status).toBe(403);
  });

  it('can be paused and ended by an Operator', async () => {
    expect((await operator.call('POST', `/api/reminders/${sharedId}/pause`)).status).toBe(200);
    expect((await operator.call('POST', `/api/reminders/${sharedId}/end`)).status).toBe(200);
  });
});
