/** Anyone who can send may create a Space; nobody may leave their only Space. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaceMembers, spaces } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
const members: Record<string, TestMember> = {};

const spaceIdOf = async (res: Response) => ((await res.json()) as { space: { id: string } }).space.id;
const myCount = async (call: TestOrg['call']) =>
  ((await (await call('GET', '/api/spaces')).json()) as { spaces: unknown[] }).spaces.length;

beforeAll(async () => {
  org = await signUpTestOrg('spacerules');
  for (const role of ['space_operator', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `spacerules-${role}`, role);
  }
}, 60_000);

afterAll(async () => {
  for (const member of Object.values(members)) {
    const made = await getDb().select({ id: spaces.id }).from(spaces).where(eq(spaces.createdBy, member.userId));
    for (const { id } of made) await getDb().delete(spaceMembers).where(eq(spaceMembers.spaceId, id));
    await getDb().delete(spaces).where(eq(spaces.createdBy, member.userId));
    await member.remove();
  }
  await removeTestOrg(org);
});

describe('POST /api/spaces', () => {
  it('lets an operator create a Space and makes them its admin', async () => {
    const operator = members['space_operator']!;
    const res = await operator.call('POST', '/api/spaces', { name: 'Operator space' });
    expect(res.status).toBe(201);
    const id = await spaceIdOf(res);
    const mine = (await (await operator.call('GET', '/api/spaces')).json()) as {
      spaces: { id: string; myRole?: string; role?: string }[];
    };
    const found = mine.spaces.find((s) => s.id === id)!;
    expect(found.myRole ?? found.role).toBe('space_admin');
  });

  it('still lets the organisation owner create one', async () => {
    expect((await org.call('POST', '/api/spaces', { name: 'Owner space' })).status).toBe(201);
  });

  it('refuses a drafter and a viewer, in plain words', async () => {
    for (const role of ['space_drafter', 'space_viewer']) {
      const res = await members[role]!.call('POST', '/api/spaces', { name: `Nope ${role}` });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe('You need to be able to send to create a Space.');
    }
  });
});

describe('POST /api/spaces/:id/leave', () => {
  it('refuses to let someone leave their only Space', async () => {
    const viewer = members['space_viewer']!;
    expect(await myCount(viewer.call)).toBe(1);
    const res = await viewer.call('POST', `/api/spaces/${org.spaceId}/leave`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe(
      'You need to be in at least one Space. Join another first.',
    );
    expect(await myCount(viewer.call)).toBe(1);
  });

  it('lets someone leave one of two Spaces', async () => {
    const viewer = members['space_viewer']!;
    const id = await spaceIdOf(await org.call('POST', '/api/spaces', { name: 'Open space' }));
    await org.call('PATCH', `/api/spaces/${id}`, { openToJoin: true });
    expect((await viewer.call('POST', `/api/spaces/${id}/join`)).status).toBe(200);
    expect(await myCount(viewer.call)).toBe(2);
    expect((await viewer.call('POST', `/api/spaces/${org.spaceId}/leave`)).status).toBe(200);
    expect(await myCount(viewer.call)).toBe(1);
  });
});
