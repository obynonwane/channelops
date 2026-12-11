import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, orgs } from '../db/index.js';

vi.mock('../services/dispatcher.js', () => ({ dispatchAnnouncement: vi.fn().mockResolvedValue('job-1') }));

const { approveAndSend } = await import('../services/announcement.js');
const { removeTestOrg, signUpTestOrg } = await import('./helpers/test-org.js');
import type { TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('trial-expiry');
});

afterAll(async () => {
  await removeTestOrg(org);
});

async function draft() {
  const [a] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'Gate', source: 'Hello', createdBy: org.userId })
    .returning();
  return a!;
}

describe('sending after the trial', () => {
  it('is refused with a plain message once the trial has ended and the organisation is still on the trial plan', async () => {
    await db
      .update(orgs)
      .set({ plan: 'trial', trialEndsAt: new Date(Date.now() - 24 * 3600 * 1000) })
      .where(eq(orgs.id, org.orgId));
    const a = await draft();
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).rejects.toThrow(/trial has ended/);
  });

  it('is not refused for an organisation that has moved to the seat plan', async () => {
    await db
      .update(orgs)
      .set({ plan: 'seat', trialEndsAt: new Date(Date.now() - 24 * 3600 * 1000) })
      .where(eq(orgs.id, org.orgId));
    const a = await draft();
    await expect(approveAndSend(db, a.id, org.orgId, org.userId)).resolves.toBeDefined();
  });
});
