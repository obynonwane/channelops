/** Editing a draft: who may, what it clears, and what the page is told. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementVersions, auditLog } from '../db/index.js';
import { upsertVariant } from '../repositories/announcements.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
const members: Record<string, TestMember> = {};

const draft = async () => {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Upgrade', source: 'At 9.' });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
};
const previews = async (id: string) =>
  ((await (await org.call('GET', `/api/announcements/${id}/variants`)).json()) as { variants: unknown[] }).variants;

beforeAll(async () => {
  org = await signUpTestOrg('draftedit');
  for (const role of ['space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `draftedit-${role}`, role);
  }
}, 60_000);

afterAll(async () => {
  for (const member of Object.values(members)) {
    await getDb().delete(announcementVersions).where(eq(announcementVersions.savedBy, member.userId));
    await getDb().delete(auditLog).where(eq(auditLog.actorId, member.userId));
    await member.remove();
  }
  await removeTestOrg(org);
});

describe('PATCH /api/announcements/:id', () => {
  it('lets a drafter edit a draft but not a viewer', async () => {
    const id = await draft();
    const body = { title: 'Changed', source: 'At 10.' };
    const denied = await members['space_viewer']!.call('PATCH', `/api/announcements/${id}`, body);
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as { error: string }).error).toBe(
      'You need to be able to write drafts in this space to do this.',
    );
    expect((await members['space_drafter']!.call('PATCH', `/api/announcements/${id}`, body)).status).toBe(200);
  });

  it('clears the old previews when the message changes, so the draft is previewed again before it is sent', async () => {
    const id = await draft();
    await upsertVariant(getDb(), id, 'slack', { text: 'At 9.' });
    expect(await previews(id)).toHaveLength(1);
    expect((await org.call('PATCH', `/api/announcements/${id}`, { source: 'At 10.' })).status).toBe(200);
    expect(await previews(id)).toHaveLength(0);
  });

  it('keeps the previews when only a setting changes', async () => {
    const id = await draft();
    await upsertVariant(getDb(), id, 'slack', { text: 'At 9.' });
    expect((await org.call('PATCH', `/api/announcements/${id}`, { trackLinks: true })).status).toBe(200);
    expect(await previews(id)).toHaveLength(1);
  });
});

describe('GET /api/announcements/:id', () => {
  it('says whether the caller may write drafts in the space', async () => {
    const id = await draft();
    const read = async (call: TestOrg['call']) =>
      ((await (await call('GET', `/api/announcements/${id}`)).json()) as { announcement: { canDraft?: boolean } })
        .announcement.canDraft;
    expect(await read(org.call)).toBe(true);
    expect(await read(members['space_drafter']!.call)).toBe(true);
    expect(await read(members['space_viewer']!.call)).toBe(false);
  });
});
