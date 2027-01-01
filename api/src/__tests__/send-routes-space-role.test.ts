/** Send, test-send, correction and SMS retry need a Space Operator or above. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, correctionLog, spaces } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

let org: TestOrg;
const members: Record<string, TestMember> = {};

async function seed(status: 'draft' | 'sent') {
  const [a] = await getDb()
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: `T-${status}`,
      source: 'x',
      createdBy: org.userId,
      status,
    })
    .returning({ id: announcements.id });
  return a!.id;
}

type Route = { name: string; status: 'draft' | 'sent'; path: (id: string) => string; body?: unknown; allowed: number };

/** `allowed` is what a permitted caller gets: the role check passed and the handler ran. */
const ROUTES: Route[] = [
  { name: 'send', status: 'draft', path: (id) => `/api/announcements/${id}/submit`, body: {}, allowed: 400 },
  { name: 'test send', status: 'draft', path: (id) => `/api/announcements/${id}/test`, allowed: 400 },
  {
    name: 'correction',
    status: 'sent',
    path: (id) => `/api/announcements/${id}/correct`,
    body: { correctedSource: 'fixed' },
    allowed: 201,
  },
  {
    name: 'correction with a new title',
    status: 'sent',
    path: (id) => `/api/announcements/${id}/correct`,
    body: { correctedSource: 'fixed', correctedTitle: 'Better title' },
    allowed: 201,
  },
  { name: 'SMS retry', status: 'sent', path: (id) => `/api/announcements/${id}/retry-sms-failed`, allowed: 200 },
];

beforeAll(async () => {
  org = await signUpTestOrg('sendrole');
  for (const [label, role] of [
    ['viewer', 'space_viewer'],
    ['drafter', 'space_drafter'],
    ['operator', 'space_operator'],
    ['spaceadmin', 'space_admin'],
  ] as const) {
    members[label] = await addTestMember(org, `sendrole${label}`, role);
  }
}, 90_000);

afterAll(async () => {
  await getDb().delete(correctionLog).where(eq(correctionLog.orgId, org.orgId));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe.each(ROUTES)('$name', (route) => {
  const call = async (who: Pick<TestOrg, 'call'>) => who.call('POST', route.path(await seed(route.status)), route.body);

  it.each(['viewer', 'drafter'])('refuses a Space %s', async (label) => {
    const res = await call(members[label]!);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'You need to be an operator in this space to do this.' });
  });

  it.each(['operator', 'spaceadmin'])('lets a Space %s through', async (label) => {
    expect((await call(members[label]!)).status).toBe(route.allowed);
  });

  it('lets the Org Owner through', async () => {
    expect((await call(org)).status).toBe(route.allowed);
  });

  it('answers 404 for an announcement that does not exist', async () => {
    const res = await org.call('POST', route.path('00000000-0000-4000-8000-000000000000'), route.body);
    expect(res.status).toBe(404);
  });
});

describe('submit for approval', () => {
  const submit = async (who: Pick<TestOrg, 'call'>) =>
    who.call('POST', `/api/announcements/${await seed('draft')}/submit`, {});

  it('lets a Space Drafter submit when the Space needs approval, and still refuses a Viewer', async () => {
    const db = getDb();
    await db.update(spaces).set({ approvalMode: true }).where(eq(spaces.id, org.spaceId));
    try {
      expect((await submit(members['drafter']!)).status).toBe(400);
      expect((await submit(members['viewer']!)).status).toBe(403);
    } finally {
      await db.update(spaces).set({ approvalMode: false }).where(eq(spaces.id, org.spaceId));
    }
  });
});
