/** DELETE /api/announcements/:id removes a draft, and only a draft. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let other: TestOrg;
const members: Record<string, TestMember> = {};

const draft = async (title: string) => {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title, source: 'Body' });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
};
const exists = async (id: string) => (await org.call('GET', `/api/announcements/${id}`)).status === 200;

beforeAll(async () => {
  org = await signUpTestOrg('draftdel');
  other = await signUpTestOrg('draftdelother');
  for (const role of ['space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `draftdel-${role}`, role);
  }
}, 60_000);

afterAll(async () => {
  for (const member of Object.values(members)) {
    await getDb().delete(auditLog).where(eq(auditLog.actorId, member.userId));
    await member.remove();
  }
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('DELETE /api/announcements/:id', () => {
  it('deletes a draft', async () => {
    const id = await draft('Delete me');
    expect((await org.call('DELETE', `/api/announcements/${id}`)).status).toBe(200);
    expect(await exists(id)).toBe(false);
  });

  it('lets a drafter delete a draft but not a viewer', async () => {
    const id = await draft('Drafter delete');
    expect((await members['space_viewer']!.call('DELETE', `/api/announcements/${id}`)).status).toBe(403);
    expect(await exists(id)).toBe(true);
    expect((await members['space_drafter']!.call('DELETE', `/api/announcements/${id}`)).status).toBe(200);
    expect(await exists(id)).toBe(false);
  });

  it('refuses an announcement that is no longer a draft', async () => {
    const id = await draft('Already scheduled');
    await getDb().update(announcements).set({ status: 'approved' }).where(eq(announcements.id, id));
    const res = await org.call('DELETE', `/api/announcements/${id}`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Only a draft can be deleted.');
    expect(await exists(id)).toBe(true);
  });

  it('does not delete the draft of another organisation', async () => {
    const id = await draft('Not yours');
    expect((await other.call('DELETE', `/api/announcements/${id}`)).status).toBe(404);
    expect(await exists(id)).toBe(true);
  });
});
