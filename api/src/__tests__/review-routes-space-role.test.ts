/** Approve, reject, cancel and reminders by Space role. Requires a live DATABASE_URL. */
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

async function seed(status: string, createdBy = members['viewer']!.userId) {
  const [a] = await getDb()
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: `T-${status}`,
      source: 'x',
      createdBy,
      status,
    })
    .returning({ id: announcements.id });
  return a!.id;
}

const REFUSAL = 'You need to be an operator in this space to do this.';
const REFUSAL_ADMIN = 'You need to be an admin of this space to do this.';

type Route = {
  name: string;
  seedStatus: string;
  suffix: string;
  body?: unknown;
  allowed: number;
  refusedRoles: string[];
  allowedRoles: string[];
  message: string;
};

const ROUTES: Route[] = [
  {
    name: 'approve',
    seedStatus: 'pending_approval',
    suffix: 'approve',
    allowed: 200,
    refusedRoles: ['viewer', 'drafter'],
    allowedRoles: ['operator', 'spaceadmin'],
    message: REFUSAL_ADMIN,
  },
  {
    name: 'reject',
    seedStatus: 'pending_approval',
    suffix: 'reject',
    body: {},
    allowed: 200,
    refusedRoles: ['viewer', 'drafter'],
    allowedRoles: ['operator', 'spaceadmin'],
    message: REFUSAL_ADMIN,
  },
  {
    name: 'cancel',
    seedStatus: 'scheduled',
    suffix: 'cancel',
    allowed: 200,
    refusedRoles: ['viewer', 'drafter'],
    allowedRoles: ['operator', 'spaceadmin'],
    message: REFUSAL,
  },
  {
    name: 'reminders',
    seedStatus: 'sent',
    suffix: 'acks/remind',
    allowed: 200,
    refusedRoles: ['viewer', 'drafter'],
    allowedRoles: ['operator', 'spaceadmin'],
    message: REFUSAL,
  },
];

beforeAll(async () => {
  org = await signUpTestOrg('reviewrole');
  await getDb().update(spaces).set({ approvalQuorum: 2 }).where(eq(spaces.id, org.spaceId));
  for (const [label, role] of [
    ['viewer', 'space_viewer'],
    ['drafter', 'space_drafter'],
    ['operator', 'space_operator'],
    ['spaceadmin', 'space_admin'],
  ] as const) {
    members[label] = await addTestMember(org, `reviewrole${label}`, role);
  }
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

describe.each(ROUTES)('$name', (route) => {
  const call = async (who: Pick<TestOrg, 'call'>) =>
    who.call('POST', `/api/announcements/${await seed(route.seedStatus)}/${route.suffix}`, route.body);

  it.each(route.refusedRoles)('refuses a Space %s', async (label) => {
    const res = await call(members[label]!);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: route.message });
  });

  it.each(route.allowedRoles)('lets a Space %s through', async (label) => {
    expect((await call(members[label]!)).status).toBe(route.allowed);
  });

  it('lets the Org Owner through', async () => {
    expect((await call(org)).status).toBe(route.allowed);
  });

  it('answers 404 for an announcement that does not exist', async () => {
    const res = await org.call(
      'POST',
      `/api/announcements/00000000-0000-4000-8000-000000000000/${route.suffix}`,
      route.body,
    );
    expect(res.status).toBe(404);
  });
});

describe('designated approvers', () => {
  const approve = async (who: Pick<TestOrg, 'call'>) =>
    who.call('POST', `/api/announcements/${await seed('pending_approval')}/approve`);

  it('lets only the people named approve, whatever their role', async () => {
    const db = getDb();
    const named = [members['operator']!.userId, members['drafter']!.userId];
    await db
      .update(spaces)
      .set({ approvalDesignated: JSON.stringify(named) })
      .where(eq(spaces.id, org.spaceId));
    try {
      expect((await approve(members['operator']!)).status).toBe(200);
      expect((await approve(members['drafter']!)).status).toBe(200);
      for (const label of ['viewer', 'spaceadmin']) {
        const res = await approve(members[label]!);
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: REFUSAL_ADMIN });
      }
    } finally {
      await db.update(spaces).set({ approvalDesignated: null }).where(eq(spaces.id, org.spaceId));
    }
  });

  it('treats an unreadable designated list as no list', async () => {
    const db = getDb();
    await db.update(spaces).set({ approvalDesignated: '{}' }).where(eq(spaces.id, org.spaceId));
    try {
      expect((await approve(members['spaceadmin']!)).status).toBe(200);
      expect((await approve(members['operator']!)).status).toBe(200);
      expect((await approve(members['drafter']!)).status).toBe(403);
    } finally {
      await db.update(spaces).set({ approvalDesignated: null }).where(eq(spaces.id, org.spaceId));
    }
  });
});
