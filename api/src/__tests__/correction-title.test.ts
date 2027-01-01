/** A correction may carry a corrected title. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, correctionLog } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const db = getDb();
let org: TestOrg;
let announcementId = '';

const correct = (body: Record<string, unknown>) =>
  org.call('POST', `/api/announcements/${announcementId}/correct`, { correctedSource: 'fixed', ...body });

const storedTitle = async (correctionId: string) =>
  (await db.query.correctionLog.findFirst({ where: eq(correctionLog.id, correctionId) }))?.correctedTitle;

beforeAll(async () => {
  org = await signUpTestOrg('corrtitle');
  const [row] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Old title',
      source: 'x',
      createdBy: org.userId,
      status: 'sent',
    })
    .returning({ id: announcements.id });
  announcementId = row!.id;
}, 90_000);

afterAll(async () => {
  await db.delete(correctionLog).where(eq(correctionLog.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('a correction with a title', () => {
  it('stores the corrected title, trimmed', async () => {
    const res = await correct({ correctedTitle: '  New title  ' });
    expect(res.status).toBe(201);
    const { correctionId } = (await res.json()) as { correctionId: string };
    expect(await storedTitle(correctionId)).toBe('New title');
  });

  it('stores nothing when no title is sent, and leaves the announcement title alone', async () => {
    const res = await correct({});
    expect(res.status).toBe(201);
    const { correctionId } = (await res.json()) as { correctionId: string };
    expect(await storedTitle(correctionId)).toBeNull();
    const row = await db.query.announcements.findFirst({ where: eq(announcements.id, announcementId) });
    expect(row?.title).toBe('Old title');
  });

  it('is refused when the announcement title has per-partner variables', async () => {
    const [row] = await db
      .insert(announcements)
      .values({
        orgId: org.orgId,
        spaceId: org.spaceId,
        title: 'Hi {{name}}',
        source: 'x',
        createdBy: org.userId,
        status: 'sent',
      })
      .returning({ id: announcements.id });
    const res = await org.call('POST', `/api/announcements/${row!.id}/correct`, {
      correctedSource: 'fixed',
      correctedTitle: 'Plain',
    });
    expect(res.status).toBe(400);
  });

  it.each([
    ['is empty', '   '],
    ['is over 200 characters', 'x'.repeat(201)],
    ['has per-partner variables', 'Hello {{name}}'],
  ])('is refused when the title %s', async (_label, title) => {
    const res = await correct({ correctedTitle: title });
    expect(res.status).toBe(400);
  });
});
