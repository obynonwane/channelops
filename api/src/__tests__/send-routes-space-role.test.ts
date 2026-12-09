/** Send, test-send, correction and SMS retry need a Space Operator or above. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { eq } from 'drizzle-orm';
import { announcements, correctionLog } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

const { correctionAdd } = vi.hoisted(() => ({ correctionAdd: vi.fn() }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: correctionAdd },
  channelDispatchQueue: { add: vi.fn() },
}));

let org: TestOrg;
let sentId = '';
let draftId = '';
const members: Record<string, TestMember> = {};

const ROUTES: Array<[string, (id: string) => string, unknown]> = [
  ['send', (id) => `/api/announcements/${id}/submit`, {}],
  ['test send', (id) => `/api/announcements/${id}/test`, undefined],
  ['correction', (id) => `/api/announcements/${id}/correct`, { correctedSource: 'fixed' }],
  ['SMS retry', (id) => `/api/announcements/${id}/retry-sms-failed`, undefined],
];

beforeAll(async () => {
  org = await signUpTestOrg('sendrole');
  const db = getDb();
  const make = async (status: string) => {
    const [a] = await db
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
  };
  sentId = await make('sent');
  draftId = await make('draft');
  for (const [label, role] of [
    ['viewer', 'space_viewer'],
    ['drafter', 'space_drafter'],
    ['operator', 'space_operator'],
  ] as const) {
    members[label] = await addTestMember(org, `sendrole${label}`, role);
  }
}, 90_000);

afterAll(async () => {
  await getDb().delete(correctionLog).where(eq(correctionLog.orgId, org.orgId));
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe.each(ROUTES)('%s', (_name, path, body) => {
  const target = (name: string) => (name === 'correction' || name === 'SMS retry' ? sentId : draftId);

  it.each(['viewer', 'drafter'])('refuses a Space %s', async (label) => {
    correctionAdd.mockClear();
    const res = await members[label]!.call('POST', path(target(_name)), body);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'You need to be an operator in this space to do this.' });
    expect(correctionAdd).not.toHaveBeenCalled();
  });

  it('lets a Space Operator through the role check', async () => {
    const res = await members['operator']!.call('POST', path(target(_name)), body);
    expect(res.status).not.toBe(403);
  });

  it('lets the Org Owner through the role check', async () => {
    const res = await org.call('POST', path(target(_name)), body);
    expect(res.status).not.toBe(403);
  });
});
