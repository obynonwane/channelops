/** Operators approving, nobody approving their own, and submitting for approval by choice. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, approvalVotes, auditLog, spaces } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

let org: TestOrg;
const members: Record<string, TestMember> = {};

async function seed(status: string, createdBy: string) {
  const [a] = await getDb()
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: `T-${status}`, source: 'x', createdBy, status })
    .returning({ id: announcements.id });
  return a!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('opapproval');
  for (const [label, role] of [
    ['drafter', 'space_drafter'],
    ['operator', 'space_operator'],
    ['operator2', 'space_operator'],
    ['spaceadmin', 'space_admin'],
  ] as const) {
    members[label] = await addTestMember(org, `opapproval${label}`, role);
  }
  await getDb().update(spaces).set({ approvalQuorum: 2 }).where(eq(spaces.id, org.spaceId));
}, 90_000);

afterAll(async () => {
  const db = getDb();
  const own = await db.query.announcements.findMany({
    where: eq(announcements.orgId, org.orgId),
    columns: { id: true },
  });
  for (const a of own) await db.delete(approvalVotes).where(eq(approvalVotes.announcementId, a.id));
  await db.delete(auditLog).where(eq(auditLog.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe('approving', () => {
  it('lets a Space Operator approve and reject another person’s announcement when no approvers are named', async () => {
    const id = await seed('pending_approval', members['drafter']!.userId);
    expect((await members['operator']!.call('POST', `/api/announcements/${id}/approve`)).status).toBe(200);
    const other = await seed('pending_approval', members['drafter']!.userId);
    expect((await members['operator']!.call('POST', `/api/announcements/${other}/reject`, {})).status).toBe(200);
  });

  it('refuses a Space Drafter', async () => {
    const id = await seed('pending_approval', members['operator']!.userId);
    const res = await members['drafter']!.call('POST', `/api/announcements/${id}/approve`);
    expect(res.status).toBe(403);
  });

  it('refuses anyone approving their own announcement, whatever their role', async () => {
    for (const who of [members['operator']!, members['spaceadmin']!, org]) {
      const id = await seed('pending_approval', who.userId);
      const res = await who.call('POST', `/api/announcements/${id}/approve`);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'You cannot approve your own announcement. Ask someone else to.' });
    }
  });
});

describe('submitting for approval by choice', () => {
  const submit = async (who: Pick<TestOrg, 'call'>, body: unknown) =>
    who.call('POST', `/api/announcements/${await seed('draft', org.userId)}/submit`, body);

  it('lets an Operator choose it when approval is off, and refuses a Drafter, who submits only when approval is on', async () => {
    expect((await submit(members['operator']!, { forApproval: true })).status).not.toBe(403);
    expect((await submit(members['drafter']!, { forApproval: true })).status).toBe(403);
    expect((await submit(members['drafter']!, {})).status).toBe(403);
  });
});
