/** Removing a Slack channel stops sends there and has the bot leave, when Slack allows. Requires a live DATABASE_URL. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';

const { leave } = vi.hoisted(() => ({ leave: vi.fn() }));
vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['conversations'] = { leave };
  }),
}));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let operator: TestMember;
let connectionId: string;
let channelId: string;
let foreignChannelId: string;

const url = (id: string, ch: string) => `/api/connectors/slack/connections/${id}/channels/${ch}/remove`;
const row = async (id: string) => (await getDb().select().from(channels).where(eq(channels.id, id)))[0]!;

beforeAll(async () => {
  org = await signUpTestOrg('slackrm');
  other = await signUpTestOrg('slackrmother');
  operator = await addTestMember(org, 'slackrmop', 'space_operator');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'W', status: 'active', meta: { token: 'enc:xoxb' } })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'slack',
      externalId: 'C1',
      name: 'general',
    })
    .returning({ id: channels.id });
  channelId = ch!.id;
  const [oc] = await db
    .insert(platformConnections)
    .values({ orgId: other.orgId, platform: 'slack', name: 'X', status: 'active', meta: { token: 'enc:xoxb' } })
    .returning({ id: platformConnections.id });
  const [fc] = await db
    .insert(channels)
    .values({ orgId: other.orgId, platformConnectionId: oc!.id, platform: 'slack', externalId: 'C9', name: 'theirs' })
    .returning({ id: channels.id });
  foreignChannelId = fc!.id;
}, 60_000);

afterAll(async () => {
  await operator.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
});

beforeEach(() => {
  leave.mockReset();
  leave.mockResolvedValue({ ok: true });
});

describe('POST /connections/:id/channels/:channelId/remove', () => {
  it('refuses someone who is not an organisation admin', async () => {
    const res = await operator.call('POST', url(connectionId, channelId));
    expect(res.status).toBe(403);
    expect((await row(channelId)).removedAt).toBeNull();
  });

  it('does not touch another organisation channel', async () => {
    const res = await org.call('POST', url(connectionId, foreignChannelId));
    expect(res.status).toBe(404);
    expect((await row(foreignChannelId)).removedAt).toBeNull();
    expect(leave).not.toHaveBeenCalled();
  });

  it('removes the channel and has the bot leave', async () => {
    const res = await org.call('POST', url(connectionId, channelId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true, botLeft: true });
    expect(leave).toHaveBeenCalledWith({ channel: 'C1' });
    expect((await row(channelId)).removedAt).not.toBeNull();
  });

  it('is gone from the list afterwards', async () => {
    const res = await org.call('GET', '/api/connectors/slack/connections');
    const { connections } = (await res.json()) as { connections: { channels: unknown[] }[] };
    expect(connections[0]!.channels).toEqual([]);
  });

  it('still removes the channel when Slack will not let the bot leave', async () => {
    await getDb().update(channels).set({ removedAt: null }).where(eq(channels.id, channelId));
    leave.mockRejectedValue(new Error('missing_scope'));
    const res = await org.call('POST', url(connectionId, channelId));
    expect(await res.json()).toEqual({ removed: true, botLeft: false });
    expect((await row(channelId)).removedAt).not.toBeNull();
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
    const res = await org.call('POST', url(conn!.id, ch!.id));
    expect(res.status).toBe(404);
    expect(leave).not.toHaveBeenCalled();
    expect((await row(ch!.id)).removedAt).toBeNull();
  });

  it('keeps the bot in a channel another organisation also uses', async () => {
    const db = getDb();
    await db.update(channels).set({ removedAt: null }).where(eq(channels.id, channelId));
    const [oc] = await db.select().from(platformConnections).where(eq(platformConnections.orgId, other.orgId));
    await db
      .insert(channels)
      .values({
        orgId: other.orgId,
        platformConnectionId: oc!.id,
        platform: 'slack',
        externalId: 'C1',
        name: 'general',
      });
    const res = await org.call('POST', url(connectionId, channelId));
    expect(await res.json()).toEqual({ removed: true, botLeft: false });
    expect(leave).not.toHaveBeenCalled();
    expect((await row(channelId)).removedAt).not.toBeNull();
  });
});
