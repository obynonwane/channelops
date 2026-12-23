/**
 * Campaigns: an announcement is in at most one campaign (choosing another moves it), a campaign must be in the same organisation
 * and Space, the campaign answers draft, scheduled and sent totals, the "add an announcement" list holds only drafts and sent
 * announcements in no campaign, and taking an announcement out or deleting the campaign leaves the announcement as it was.
 * Requires a live DATABASE_URL (throwaway users, organisations and rows are created and removed).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, spaces } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let spaceTwo = '';

type Json = {
  campaign: { id: string };
  announcement: { id: string; campaign: { id: string; name: string } | null };
  announcements: { id: string; announcementId: string }[];
  totals: { draft: number; scheduled: number; sent: number };
  nextCursor: string;
};

const json = async (res: Response | Promise<Response>): Promise<Json> => (await res).json() as Promise<Json>;

async function campaign(who: TestOrg, spaceId: string, name: string) {
  return (await json(who.call('POST', '/api/campaigns', { name, spaceId }))).campaign.id as string;
}

async function draft(who: TestOrg, spaceId: string, title: string, campaignId?: string) {
  const res = await who.call('POST', '/api/announcements', { spaceId, title, source: 'Hello', campaignId });
  return { status: res.status, id: ((await res.json()) as Partial<Json>).announcement?.id ?? '' };
}

const setStatus = (id: string, status: 'sent' | 'scheduled' | 'cancelled') =>
  getDb().update(announcements).set({ status }).where(eq(announcements.id, id));

const inCampaign = async (campaignId: string) =>
  (await json(org.call('GET', `/api/campaigns/${campaignId}`))).announcements.map((a) => a.announcementId);

beforeAll(async () => {
  org = await signUpTestOrg('campaign-attach');
  other = await signUpTestOrg('campaign-attach-other');
  const [two] = await getDb()
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second Space', createdBy: org.userId })
    .returning();
  spaceTwo = two!.id;
}, 90_000);

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('one campaign per announcement', () => {
  it('moves an announcement to the campaign it is added to last', async () => {
    const a = await campaign(org, org.spaceId, 'A');
    const b = await campaign(org, org.spaceId, 'B');
    const { id } = await draft(org, org.spaceId, 'Moves');
    expect((await org.call('POST', `/api/campaigns/${a}/announcements`, { announcementId: id })).status).toBe(201);
    expect((await org.call('POST', `/api/campaigns/${b}/announcements`, { announcementId: id })).status).toBe(201);
    expect(await inCampaign(a)).toEqual([]);
    expect(await inCampaign(b)).toEqual([id]);
    const shown = (await json(org.call('GET', `/api/announcements/${id}`))).announcement;
    expect(shown.campaign).toEqual({ id: b, name: 'B' });
  });

  it('shows no campaign for an announcement that is in none', async () => {
    const { id } = await draft(org, org.spaceId, 'Loose');
    expect((await json(org.call('GET', `/api/announcements/${id}`))).announcement.campaign).toBeNull();
  });

  it('refuses the database a second link for the same announcement', async () => {
    const a = await campaign(org, org.spaceId, 'Twice A');
    const b = await campaign(org, org.spaceId, 'Twice B');
    const { id } = await draft(org, org.spaceId, 'Twice', a);
    const { campaignAnnouncements } = await import('../db/index.js');
    await expect(getDb().insert(campaignAnnouncements).values({ campaignId: b, announcementId: id })).rejects.toThrow();
  });
});

describe('same organisation and Space', () => {
  it("does not add to or read another organisation's campaign", async () => {
    const theirs = await campaign(other, other.spaceId, 'Theirs');
    const { id } = await draft(org, org.spaceId, 'Mine');
    expect((await org.call('POST', `/api/campaigns/${theirs}/announcements`, { announcementId: id })).status).toBe(404);
    expect((await draft(org, org.spaceId, 'Mine too', theirs)).status).toBe(404);
    expect((await org.call('GET', `/api/campaigns/${theirs}/available-announcements`)).status).toBe(404);
  });

  it('refuses a campaign from a different Space when adding, creating and updating', async () => {
    const elsewhere = await campaign(org, spaceTwo, 'Elsewhere');
    const { id } = await draft(org, org.spaceId, 'Here');
    expect((await org.call('POST', `/api/campaigns/${elsewhere}/announcements`, { announcementId: id })).status).toBe(
      400,
    );
    expect((await draft(org, org.spaceId, 'Here too', elsewhere)).status).toBe(400);
    expect((await org.call('PATCH', `/api/announcements/${id}`, { campaignId: elsewhere })).status).toBe(400);
    expect(await inCampaign(elsewhere)).toEqual([]);
  });
});

describe('a refused campaign changes nothing', () => {
  it('leaves the draft as it was when the campaign is from another Space', async () => {
    const elsewhere = await campaign(org, spaceTwo, 'Refused');
    const { id } = await draft(org, org.spaceId, 'Untouched title');
    const res = await org.call('PATCH', `/api/announcements/${id}`, { title: 'Changed', campaignId: elsewhere });
    expect(res.status).toBe(400);
    const row = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(row?.title).toBe('Untouched title');
  });
});

describe('composer choice', () => {
  it('puts a new draft in the chosen campaign, moves it on update and takes it out with null', async () => {
    const a = await campaign(org, org.spaceId, 'Composer A');
    const b = await campaign(org, org.spaceId, 'Composer B');
    const { id } = await draft(org, org.spaceId, 'Composed', a);
    expect(await inCampaign(a)).toEqual([id]);
    expect((await org.call('PATCH', `/api/announcements/${id}`, { campaignId: b })).status).toBe(200);
    expect(await inCampaign(a)).toEqual([]);
    expect(await inCampaign(b)).toEqual([id]);
    expect((await org.call('PATCH', `/api/announcements/${id}`, { campaignId: null })).status).toBe(200);
    expect(await inCampaign(b)).toEqual([]);
  });

  it('leaves the campaign alone when an update does not mention it', async () => {
    const a = await campaign(org, org.spaceId, 'Untouched');
    const { id } = await draft(org, org.spaceId, 'Retitled', a);
    await org.call('PATCH', `/api/announcements/${id}`, { title: 'New title' });
    expect(await inCampaign(a)).toEqual([id]);
  });
});

describe('campaign page', () => {
  it('counts draft, scheduled and sent announcements', async () => {
    const c = await campaign(org, org.spaceId, 'Totals');
    const d = await draft(org, org.spaceId, 'T draft', c);
    const s1 = await draft(org, org.spaceId, 'T sent 1', c);
    const s2 = await draft(org, org.spaceId, 'T sent 2', c);
    const sc = await draft(org, org.spaceId, 'T scheduled', c);
    const x = await draft(org, org.spaceId, 'T cancelled', c);
    await setStatus(s1.id, 'sent');
    await setStatus(s2.id, 'sent');
    await setStatus(sc.id, 'scheduled');
    await setStatus(x.id, 'cancelled');
    const body = await json(org.call('GET', `/api/campaigns/${c}`));
    expect(body.totals).toEqual({ draft: 1, scheduled: 1, sent: 2 });
    expect(body.announcements).toHaveLength(5);
    expect(d.id).toBeTruthy();
  });

  it('lists only drafts and sent announcements of its Space that are in no campaign', async () => {
    const c = await campaign(org, org.spaceId, 'Available');
    const free = await draft(org, org.spaceId, 'Free draft');
    const sent = await draft(org, org.spaceId, 'Free sent');
    await setStatus(sent.id, 'sent');
    const cancelled = await draft(org, org.spaceId, 'Free cancelled');
    await setStatus(cancelled.id, 'cancelled');
    const taken = await draft(org, org.spaceId, 'Taken', c);
    const elsewhere = await draft(org, spaceTwo, 'Other Space');
    const ids = (await json(org.call('GET', `/api/campaigns/${c}/available-announcements`))).announcements.map(
      (a) => a.id,
    );
    expect(ids).toContain(free.id);
    expect(ids).toContain(sent.id);
    for (const not of [cancelled.id, taken.id, elsewhere.id]) expect(ids).not.toContain(not);
  });

  it('reads the list one page at a time', async () => {
    const c = await campaign(org, org.spaceId, 'Paged');
    for (const n of [1, 2, 3]) await draft(org, org.spaceId, `Paged ${n}`);
    const first = await json(org.call('GET', `/api/campaigns/${c}/available-announcements?limit=2`));
    expect(first.announcements).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const next = await json(
      org.call(
        'GET',
        `/api/campaigns/${c}/available-announcements?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`,
      ),
    );
    const seen = new Set([...first.announcements, ...next.announcements].map((a) => a.id));
    expect(seen.size).toBe(first.announcements.length + next.announcements.length);
    expect((await org.call('GET', `/api/campaigns/${c}/available-announcements?cursor=nonsense`)).status).toBe(400);
  });
});

describe('order', () => {
  it('puts each added announcement after the ones already there', async () => {
    const c = await campaign(org, org.spaceId, 'Ordered');
    const one = await draft(org, org.spaceId, 'First', c);
    const two = await draft(org, org.spaceId, 'Second', c);
    const three = await draft(org, org.spaceId, 'Third', c);
    expect(await inCampaign(c)).toEqual([one.id, two.id, three.id]);
    await org.call('POST', `/api/campaigns/${c}/announcements`, { announcementId: three.id, sendOrder: 0 });
    await org.call('POST', `/api/campaigns/${c}/announcements`, { announcementId: one.id, sendOrder: 5 });
    expect(await inCampaign(c)).toEqual([three.id, two.id, one.id]);
  });
});

describe('leaving a campaign', () => {
  it('keeps the announcement when it is taken out and when the campaign is deleted', async () => {
    const c = await campaign(org, org.spaceId, 'Leaving');
    const { id } = await draft(org, org.spaceId, 'Stays', c);
    await setStatus(id, 'sent');
    expect((await org.call('DELETE', `/api/campaigns/${c}/announcements/${id}`)).status).toBe(200);
    const row = () => getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect((await row())?.status).toBe('sent');
    await org.call('POST', `/api/campaigns/${c}/announcements`, { announcementId: id });
    expect((await org.call('DELETE', `/api/campaigns/${c}`)).status).toBe(200);
    expect((await row())?.title).toBe('Stays');
  });
});
