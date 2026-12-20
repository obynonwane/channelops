/** Removing a Telegram group stops sends there and has the bot leave, when Telegram allows. Requires a live DATABASE_URL. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);
vi.stubEnv('TELEGRAM_BOT_TOKEN', '111:shared');

import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let operator: TestMember;
let connectionId: string;
let channelId: string;
let foreignChannelId: string;

const GROUP = '-100771100';
const url = (ch: string) => `/api/connectors/telegram/channels/${ch}/remove`;
const row = async (id: string) => (await getDb().select().from(channels).where(eq(channels.id, id)))[0]!;
const reply = (ok: boolean) => Promise.resolve({ json: () => Promise.resolve({ ok }) });

beforeAll(async () => {
  org = await signUpTestOrg('tgrm');
  other = await signUpTestOrg('tgrmother');
  operator = await addTestMember(org, 'tgrmop', 'space_operator');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'telegram', name: '@bot', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'telegram',
      externalId: GROUP,
      name: 'Partners',
    })
    .returning({ id: channels.id });
  channelId = ch!.id;
  const [oc] = await db
    .insert(platformConnections)
    .values({ orgId: other.orgId, platform: 'telegram', name: '@bot', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [fc] = await db
    .insert(channels)
    .values({
      orgId: other.orgId,
      platformConnectionId: oc!.id,
      platform: 'telegram',
      externalId: '-100771199',
      name: 'Theirs',
    })
    .returning({ id: channels.id });
  foreignChannelId = fc!.id;
}, 60_000);

afterAll(async () => {
  await operator.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
});

beforeEach(async () => {
  await getDb().update(channels).set({ removedAt: null }).where(eq(channels.id, channelId));
  mockFetch.mockReset();
  mockFetch.mockImplementation(() => reply(true));
});

describe('POST /channels/:id/remove', () => {
  it('refuses someone who is not an organisation admin', async () => {
    const res = await operator.call('POST', url(channelId));
    expect(res.status).toBe(403);
    expect((await row(channelId)).removedAt).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not touch another organisation group', async () => {
    const res = await org.call('POST', url(foreignChannelId));
    expect(res.status).toBe(404);
    expect((await row(foreignChannelId)).removedAt).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('removes the group and has the bot leave', async () => {
    const res = await org.call('POST', url(channelId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true, botLeft: true, groupShared: false });
    const [calledUrl, init] = mockFetch.mock.calls[0] as [string, { body: string }];
    expect(calledUrl).toBe('https://api.telegram.org/bot111:shared/leaveChat');
    expect(JSON.parse(init.body)).toEqual({ chat_id: GROUP });
    expect((await row(channelId)).removedAt).not.toBeNull();
  });

  it('is gone from the list afterwards', async () => {
    await org.call('POST', url(channelId));
    const res = await org.call('GET', '/api/connectors/telegram/connections');
    const { connections } = (await res.json()) as { connections: { channels: unknown[] }[] };
    expect(connections[0]!.channels).toEqual([]);
  });

  it('still removes the group when Telegram will not let the bot leave', async () => {
    mockFetch.mockImplementation(() => reply(false));
    const res = await org.call('POST', url(channelId));
    expect(await res.json()).toEqual({ removed: true, botLeft: false, groupShared: false });
    expect((await row(channelId)).removedAt).not.toBeNull();
  });

  it('still removes the group when the call to Telegram fails', async () => {
    mockFetch.mockRejectedValue(new Error('network'));
    const res = await org.call('POST', url(channelId));
    expect(await res.json()).toEqual({ removed: true, botLeft: false, groupShared: false });
  });

  it('gives not found when the organisation has no Telegram connection', async () => {
    const lone = await signUpTestOrg('tgrmnone');
    try {
      const res = await lone.call('POST', url(channelId));
      expect(res.status).toBe(404);
    } finally {
      await removeTestOrg(lone);
    }
  });

  it('does not use another platform connection', async () => {
    const db = getDb();
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'discord', name: 'D', status: 'active', meta: { token: 'enc:bot' } })
      .returning({ id: platformConnections.id });
    const [ch] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'discord', externalId: 'D1', name: 'd' })
      .returning({ id: channels.id });
    const res = await org.call('POST', url(ch!.id));
    expect(res.status).toBe(404);
    expect(mockFetch).not.toHaveBeenCalled();
    expect((await row(ch!.id)).removedAt).toBeNull();
  });

  it('keeps the bot in a group another organisation also uses', async () => {
    const db = getDb();
    await db.update(channels).set({ removedAt: null }).where(eq(channels.id, channelId));
    const [oc] = await db.select().from(platformConnections).where(eq(platformConnections.orgId, other.orgId));
    await db.insert(channels).values({
      orgId: other.orgId,
      platformConnectionId: oc!.id,
      platform: 'telegram',
      externalId: GROUP,
      name: 'Partners',
    });
    const res = await org.call('POST', url(channelId));
    expect(await res.json()).toEqual({ removed: true, botLeft: false, groupShared: true });
    expect(mockFetch).not.toHaveBeenCalled();
    expect((await row(channelId)).removedAt).not.toBeNull();
  });
});
