/** Who an announcement goes to: chosen on the draft, resolved at approval, stored as delivery rows. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { deliveryLog, platformConnections, spaces, variants } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { ensureAudience } from '../repositories/audiences.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../services/formatter.js', () => ({
  formatForPlatforms: vi.fn(async (_s: string, _t: string, platforms: string[]) =>
    platforms.map((platform) => ({ platform, payload: { text: 'x' } })),
  ),
}));

let org: TestOrg;
let other: TestOrg;
let validators: string;
let exchanges: string;
let slackA: string;
let slackB: string;
let tgOnly: string;
let both: string;
let foreignAudience: string;

async function channel(connId: string, platform: 'slack' | 'telegram', externalId: string, audienceIds: string[]) {
  const row = await upsertChannel(
    getDb(),
    { orgId: org.orgId, platformConnectionId: connId, platform, externalId, name: externalId },
    { audienceIds },
  );
  return row.id;
}

async function audienceOfAnotherSpace(owner: TestOrg): Promise<string> {
  const [second] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Elsewhere', createdBy: owner.userId })
    .returning({ id: spaces.id });
  const row = await ensureAudience(getDb(), { orgId: owner.orgId, spaceId: second!.id }, 'Elsewhere', owner.userId);
  return row.id;
}

async function draft(): Promise<string> {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Hello', source: 'Hello' });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
}

const patch = (id: string, body: unknown) => org.call('PATCH', `/api/announcements/${id}`, body);
const recipients = async (id: string) =>
  (await (await org.call('GET', `/api/announcements/${id}/recipients`)).json()) as {
    mode: string;
    count: number;
    channels: { id: string; platform: string }[];
  };

beforeAll(async () => {
  org = await signUpTestOrg('recip');
  other = await signUpTestOrg('recipother');
  const db = getDb();
  const [slack] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [tg] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'telegram', name: 'Bot', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  validators = await testAudienceId(org.orgId, 'Validators');
  exchanges = await testAudienceId(org.orgId, 'Exchanges');
  foreignAudience = await testAudienceId(other.orgId, 'Theirs');
  slackA = await channel(slack!.id, 'slack', 'C1', [validators]);
  slackB = await channel(slack!.id, 'slack', 'C2', [exchanges]);
  tgOnly = await channel(tg!.id, 'telegram', '-100', [exchanges]);
  both = await channel(slack!.id, 'slack', 'C3', [validators, exchanges]);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('choosing recipients on a draft', () => {
  it('defaults to everyone: every live channel of the Space', async () => {
    const r = await recipients(await draft());
    expect(r.mode).toBe('all');
    expect(r.count).toBe(4);
  });

  it('audiences: a channel in two chosen audiences counts once', async () => {
    const id = await draft();
    const res = await patch(id, { audienceMode: 'audiences', audienceIds: [validators, exchanges] });
    expect(res.status).toBe(200);
    const r = await recipients(id);
    expect(r.count).toBe(4);
    expect(r.channels.filter((c) => c.id === both)).toHaveLength(1);
  });

  it('audiences: only the chosen audience', async () => {
    const id = await draft();
    await patch(id, { audienceMode: 'audiences', audienceIds: [validators] });
    const ids = (await recipients(id)).channels.map((c) => c.id).sort();
    expect(ids).toEqual([slackA, both].sort());
  });

  it('specific channels: only those', async () => {
    const id = await draft();
    await patch(id, { audienceMode: 'channels', channelIds: [slackB, tgOnly] });
    const ids = (await recipients(id)).channels.map((c) => c.id).sort();
    expect(ids).toEqual([slackB, tgOnly].sort());
  });

  it("refuses another organisation's audience", async () => {
    const id = await draft();
    const res = await patch(id, { audienceMode: 'audiences', audienceIds: [foreignAudience] });
    expect(res.status).toBe(400);
  });

  it("refuses another Space's audience", async () => {
    const id = await draft();
    const res = await patch(id, { audienceMode: 'audiences', audienceIds: [await audienceOfAnotherSpace(org)] });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('That audience is not in this Space.');
  });

  it('refuses a channel that is not in the Space', async () => {
    const id = await draft();
    const res = await patch(id, { audienceMode: 'channels', channelIds: ['00000000-0000-0000-0000-000000000000'] });
    expect(res.status).toBe(400);
  });
});

describe('preview and submit', () => {
  it('builds previews only for the platforms of the chosen channels', async () => {
    const id = await draft();
    await patch(id, { audienceMode: 'channels', channelIds: [slackA] });
    const res = await org.call('POST', `/api/announcements/${id}/format`);
    expect(res.status).toBe(200);
    const rows = await getDb().select().from(variants).where(eq(variants.announcementId, id));
    expect(rows.map((v) => v.platform)).toEqual(['slack']);
  });

  it('refuses to submit an empty selection', async () => {
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    await patch(id, { audienceMode: 'audiences', audienceIds: [] });
    const res = await org.call('POST', `/api/announcements/${id}/submit`, { force: true });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/choose who/i);
  });

  it('refuses when a chosen channel has no preview yet, and says which platform', async () => {
    const id = await draft();
    await patch(id, { audienceMode: 'channels', channelIds: [slackA] });
    await org.call('POST', `/api/announcements/${id}/format`);
    await patch(id, { audienceMode: 'channels', channelIds: [slackA, tgOnly] });
    const res = await org.call('POST', `/api/announcements/${id}/submit`, { force: true });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Preview again to include Telegram.');
  });
});

describe('approval fixes the recipients', () => {
  it('writes one delivery row for each resolved channel and no others', async () => {
    const id = await draft();
    await patch(id, { audienceMode: 'audiences', audienceIds: [validators] });
    await org.call('POST', `/api/announcements/${id}/format`);
    const res = await org.call('POST', `/api/announcements/${id}/submit`, { force: true });
    expect(res.status).toBe(200);
    const rows = await getDb().select().from(deliveryLog).where(eq(deliveryLog.announcementId, id));
    expect(rows.map((r) => r.channelId).sort()).toEqual([slackA, both].sort());
  });
});
