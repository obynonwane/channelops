/** The announcement answer says whether the caller may send in its space. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let announcementId = '';
const members: Record<string, TestMember> = {};

const read = async (call: TestOrg['call']) => {
  const res = await call('GET', `/api/announcements/${announcementId}`);
  return ((await res.json()) as { announcement: { canOperate?: boolean } }).announcement;
};

beforeAll(async () => {
  org = await signUpTestOrg('perm-owner');
  for (const role of ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `perm-${role}`, role);
  }
  const created = await org.call('POST', '/api/announcements', {
    spaceId: org.spaceId,
    title: 'Hello',
    source: 'Hello partners',
  });
  announcementId = ((await created.json()) as { announcement: { id: string } }).announcement.id;
});

afterAll(async () => {
  for (const member of Object.values(members)) await member.remove();
  await removeTestOrg(org);
});

describe('GET /api/announcements/:id', () => {
  it('says the owner, a space admin and a space operator may send in the space', async () => {
    expect((await read(org.call)).canOperate).toBe(true);
    expect((await read(members['space_admin']!.call)).canOperate).toBe(true);
    expect((await read(members['space_operator']!.call)).canOperate).toBe(true);
  });

  it('says a drafter and a viewer may not', async () => {
    expect((await read(members['space_drafter']!.call)).canOperate).toBe(false);
    expect((await read(members['space_viewer']!.call)).canOperate).toBe(false);
  });
});
