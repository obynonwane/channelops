/**
 * An id in a Space the caller cannot see answers the same as an unknown id, when attaching an announcement to a campaign
 * and when linking a draft to one. Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, campaigns, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let operator: TestMember;
let spaceA: string;
let spaceB: string;
let campaignA: string;
let campaignB: string;
let annA: string;
let annB: string;

const idOf = async (res: Response, key: 'campaign' | 'announcement') => {
  const id = ((await res.json()) as Record<string, { id: string } | undefined>)[key]?.id;
  if (!res.ok || !id) throw new Error(`setup failed: ${key} not created (${res.status})`);
  return id;
};

beforeAll(async () => {
  owner = await signUpTestOrg('campaign-unseen');
  spaceA = owner.spaceId;
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  operator = await addTestMember(owner, 'campaign-unseen-op', 'space_operator');
  campaignA = await idOf(await owner.call('POST', '/api/campaigns', { spaceId: spaceA, name: 'In A' }), 'campaign');
  campaignB = await idOf(await owner.call('POST', '/api/campaigns', { spaceId: spaceB, name: 'In B' }), 'campaign');
  annA = await idOf(
    await owner.call('POST', '/api/announcements', { spaceId: spaceA, title: 'A', source: 'x' }),
    'announcement',
  );
  annB = await idOf(
    await owner.call('POST', '/api/announcements', { spaceId: spaceB, title: 'B', source: 'x' }),
    'announcement',
  );
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await getDb().delete(campaigns).where(eq(campaigns.orgId, owner.orgId));
  await operator.remove();
  await removeTestOrg(owner);
});

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('attaching an announcement to a campaign', () => {
  it('answers 404 for an announcement in a Space the caller cannot see, like an unknown id', async () => {
    const attach = (announcementId: string) =>
      operator.call('POST', `/api/campaigns/${campaignA}/announcements`, { announcementId });
    expect((await attach(UNKNOWN)).status).toBe(404);
    expect((await attach(annB)).status).toBe(404);
  });

  it('still says "different Space" to someone who can see both Spaces', async () => {
    const res = await owner.call('POST', `/api/campaigns/${campaignA}/announcements`, { announcementId: annB });
    expect(res.status).toBe(400);
  });
});

describe('linking a draft to a campaign', () => {
  it('answers 404 for a campaign in a Space the caller cannot see, like an unknown id', async () => {
    const link = (campaignId: string) => operator.call('PATCH', `/api/announcements/${annA}`, { campaignId });
    expect((await link(UNKNOWN)).status).toBe(404);
    expect((await link(campaignB)).status).toBe(404);
  });

  it('answers a new draft the same way', async () => {
    const create = (campaignId: string) =>
      operator.call('POST', '/api/announcements', { spaceId: spaceA, title: 'T', source: 'x', campaignId });
    const unknown = await create(UNKNOWN);
    const unseen = await create(campaignB);
    expect(unseen.status).toBe(404);
    expect(await unseen.json()).toEqual(await unknown.json());
  });

  it('still says "different Space" to someone who can see both Spaces', async () => {
    expect((await owner.call('PATCH', `/api/announcements/${annA}`, { campaignId: campaignB })).status).toBe(400);
  });
});
