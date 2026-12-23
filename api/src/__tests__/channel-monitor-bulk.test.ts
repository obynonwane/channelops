/**
 * "See partner replies" for every channel of one platform in a Space: only that platform, only that Space, only people who
 * may operate the Space, send-only channels skipped on the way in, and a channel shared in view-only is left alone, and only changed channels are counted.
 * Requires a live DATABASE_URL (throwaway users, organisations and channels are created and removed).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments, platformConnections } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let operator: TestMember;
let connectionId = '';

const flag = async (name: string) =>
  (await getDb().query.channels.findFirst({ where: eq(channels.name, name), columns: { monitor: true } }))?.monitor;

async function addChannel(name: string, platform: string, extra: Partial<typeof channels.$inferInsert> = {}) {
  const db = getDb();
  const [row] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connectionId, platform, externalId: name, name, ...extra })
    .returning({ id: channels.id });
  await db.insert(channelSpaceAssignments).values({ channelId: row!.id, spaceId: org.spaceId, assignedBy: org.userId });
  return row!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('monitor-bulk');
  other = await signUpTestOrg('monitor-bulk-other');
  viewer = await addTestMember(org, 'monitor-bulk-viewer', 'space_viewer');
  operator = await addTestMember(org, 'monitor-bulk-operator', 'space_operator');
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'ws', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  await addChannel('slack-a', 'slack');
  await addChannel('slack-b', 'slack');
  await addChannel('slack-send-only', 'slack', { sendOnly: true });
  await addChannel('telegram-a', 'telegram');
}, 90_000);

afterAll(async () => {
  await viewer.remove();
  await operator.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

const bulk = (who: { call: TestOrg['call'] }, body: Record<string, unknown>) =>
  who.call('PATCH', '/api/channels/monitor', body);

describe('PATCH /api/channels/monitor', () => {
  it('turns replies on for one platform in the Space only, skipping send-only channels', async () => {
    const res = await bulk(org, { platform: 'slack', spaceId: org.spaceId, monitor: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ changed: 2, connectionIds: [connectionId] });
    expect(await flag('slack-a')).toBe(true);
    expect(await flag('slack-b')).toBe(true);
    expect(await flag('slack-send-only')).toBe(false);
    expect(await flag('telegram-a')).toBe(false);
  });

  it('turns them off again, send-only channels included', async () => {
    const res = await bulk(org, { platform: 'slack', spaceId: org.spaceId, monitor: false });
    expect(await res.json()).toEqual({ changed: 2, connectionIds: [connectionId] });
    expect(await flag('slack-a')).toBe(false);
  });

  it('counts only channels whose setting changed', async () => {
    const res = await bulk(org, { platform: 'slack', spaceId: org.spaceId, monitor: false });
    expect(await res.json()).toEqual({ changed: 0, connectionIds: [] });
  });

  it('leaves a channel that is only shared in to look at', async () => {
    const id = await addChannel('slack-shared', 'slack');
    await getDb()
      .update(channelSpaceAssignments)
      .set({ shareMode: 'view_only' })
      .where(eq(channelSpaceAssignments.channelId, id));
    const res = await bulk(org, { platform: 'slack', spaceId: org.spaceId, monitor: true });
    expect(((await res.json()) as { changed: number }).changed).toBe(2);
    expect(await flag('slack-shared')).toBe(false);
    await bulk(org, { platform: 'slack', spaceId: org.spaceId, monitor: false });
  });

  it('lets a Space Operator do it and refuses a Viewer', async () => {
    expect((await bulk(operator, { platform: 'telegram', spaceId: org.spaceId, monitor: true })).status).toBe(200);
    expect(await flag('telegram-a')).toBe(true);
    const refused = await bulk(viewer, { platform: 'telegram', spaceId: org.spaceId, monitor: false });
    expect(refused.status).toBe(403);
    expect(await flag('telegram-a')).toBe(true);
  });

  it("does not touch another organisation's Space", async () => {
    const res = await bulk(other, { platform: 'slack', spaceId: org.spaceId, monitor: true });
    expect(res.status).toBe(404);
    expect(await flag('slack-a')).toBe(false);
  });

  it('refuses a body that is not valid', async () => {
    expect((await bulk(org, { platform: 'slack', monitor: true })).status).toBe(400);
  });
});
