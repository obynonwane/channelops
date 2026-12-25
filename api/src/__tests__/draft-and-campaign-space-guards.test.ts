/**
 * Creating a draft, and every campaign route, answer to the Space the row is in: a person who cannot see the Space gets
 * "not found", someone who can see it but lacks the role gets "forbidden". Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, campaigns, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let viewer: TestMember;
let drafter: TestMember;
let operator: TestMember;
let spaceA: string;
let spaceB: string;
let campaignA: string;
let campaignB: string;

type Caller = TestOrg | TestMember;
const draft = (who: Caller, spaceId: string) =>
  who.call('POST', '/api/announcements', { spaceId, title: 'Probe', source: 'Hello' });
const makeCampaign = (who: Caller, spaceId: string, name = 'Probe') =>
  who.call('POST', '/api/campaigns', { spaceId, name });

beforeAll(async () => {
  owner = await signUpTestOrg('space-guards');
  spaceA = owner.spaceId;
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  viewer = await addTestMember(owner, 'space-guards-vw', 'space_viewer');
  drafter = await addTestMember(owner, 'space-guards-dr', 'space_drafter');
  operator = await addTestMember(owner, 'space-guards-op', 'space_operator');
  campaignA = ((await (await makeCampaign(owner, spaceA, 'In A')).json()) as { campaign: { id: string } }).campaign.id;
  campaignB = ((await (await makeCampaign(owner, spaceB, 'In B')).json()) as { campaign: { id: string } }).campaign.id;
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await getDb().delete(campaigns).where(eq(campaigns.orgId, owner.orgId));
  await viewer.remove();
  await drafter.remove();
  await operator.remove();
  await removeTestOrg(owner);
});

describe('creating a draft', () => {
  it('is refused for a Viewer in the Space, and answers not found for a Space they are not in', async () => {
    expect((await draft(viewer, spaceA)).status).toBe(403);
    expect((await draft(viewer, spaceB)).status).toBe(404);
  });

  it.each([
    ['a Drafter', () => drafter],
    ['an Operator', () => operator],
    ['the Org Owner', () => owner],
  ])('is allowed for %s in their Space', async (_name, who) => {
    expect((await draft(who(), spaceA)).status).toBe(201);
  });

  it('answers not found for a Drafter or Operator of another Space', async () => {
    expect((await draft(drafter, spaceB)).status).toBe(404);
    expect((await draft(operator, spaceB)).status).toBe(404);
  });

  it('lets the Org Owner draft in any Space', async () => {
    expect((await draft(owner, spaceB)).status).toBe(201);
  });
});

describe('campaigns', () => {
  it('can be created by an Operator or Org Owner, not by a Drafter or Viewer, and not in a Space you cannot see', async () => {
    expect((await makeCampaign(operator, spaceA)).status).toBe(201);
    expect((await makeCampaign(drafter, spaceA)).status).toBe(403);
    expect((await makeCampaign(viewer, spaceA)).status).toBe(403);
    expect((await makeCampaign(operator, spaceB)).status).toBe(404);
  });

  it('lists only the campaigns of the Spaces the person belongs to', async () => {
    const list = async (who: Caller, query = '') => {
      const res = await who.call('GET', `/api/campaigns${query}`);
      return {
        status: res.status,
        names: ((await res.json()) as { campaigns?: { name: string }[] }).campaigns?.map((c) => c.name),
      };
    };
    expect((await list(viewer)).names).not.toContain('In B');
    expect((await list(viewer)).names).toContain('In A');
    expect((await list(viewer, `?spaceId=${spaceB}`)).status).toBe(404);
    expect((await list(owner)).names).toEqual(expect.arrayContaining(['In A', 'In B']));
  });

  it('is read by anyone who can see its Space, and not found by anyone else', async () => {
    expect((await viewer.call('GET', `/api/campaigns/${campaignA}`)).status).toBe(200);
    expect((await viewer.call('GET', `/api/campaigns/${campaignB}`)).status).toBe(404);
    expect((await viewer.call('GET', `/api/campaigns/${campaignB}/available-announcements`)).status).toBe(404);
  });

  it('is changed or deleted only by an Operator of its Space', async () => {
    expect((await viewer.call('PUT', `/api/campaigns/${campaignA}`, { name: 'Renamed' })).status).toBe(403);
    expect((await drafter.call('PUT', `/api/campaigns/${campaignA}`, { name: 'Renamed' })).status).toBe(403);
    expect((await operator.call('PUT', `/api/campaigns/${campaignB}`, { name: 'Renamed' })).status).toBe(404);
    expect((await viewer.call('DELETE', `/api/campaigns/${campaignA}`)).status).toBe(403);
    expect((await operator.call('DELETE', `/api/campaigns/${campaignB}`)).status).toBe(404);
    expect((await operator.call('PUT', `/api/campaigns/${campaignA}`, { name: 'Renamed by operator' })).status).toBe(
      200,
    );
  });

  it('has announcements added or taken out only by an Operator of its Space', async () => {
    const made = await owner.call('POST', '/api/announcements', { spaceId: spaceA, title: 'To add', source: 'x' });
    const annId = ((await made.json()) as { announcement: { id: string } }).announcement.id;
    const add = (who: Caller) =>
      who.call('POST', `/api/campaigns/${campaignA}/announcements`, { announcementId: annId });
    expect((await add(viewer)).status).toBe(403);
    expect((await add(drafter)).status).toBe(403);
    expect((await add(operator)).status).toBe(201);
    expect((await viewer.call('DELETE', `/api/campaigns/${campaignA}/announcements/${annId}`)).status).toBe(403);
    expect((await operator.call('DELETE', `/api/campaigns/${campaignA}/announcements/${annId}`)).status).toBe(200);
  });
});

describe('linking a draft to a campaign', () => {
  it('needs the Operator role: a Drafter cannot link or unlink through the draft routes', async () => {
    const made = await draft(drafter, spaceA);
    expect(made.status).toBe(201);
    const id = ((await made.json()) as { announcement: { id: string } }).announcement.id;
    expect((await drafter.call('PATCH', `/api/announcements/${id}`, { campaignId: campaignA })).status).toBe(403);
    expect((await drafter.call('PATCH', `/api/announcements/${id}`, { campaignId: null })).status).toBe(403);
    const withCampaign = await drafter.call('POST', '/api/announcements', {
      spaceId: spaceA,
      title: 'Linked',
      source: 'Hello',
      campaignId: campaignA,
    });
    expect(withCampaign.status).toBe(403);
    expect((await drafter.call('PATCH', `/api/announcements/${id}`, { title: 'Renamed' })).status).toBe(200);
  });

  it('is allowed for an Operator', async () => {
    const made = await draft(operator, spaceA);
    const id = ((await made.json()) as { announcement: { id: string } }).announcement.id;
    expect((await operator.call('PATCH', `/api/announcements/${id}`, { campaignId: campaignA })).status).toBe(200);
  });
});
