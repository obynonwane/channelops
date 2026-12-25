/** Who may put a channel into a Space or take it out. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { addChannelAudiences } from '../repositories/audiences.js';
import { channelSpaceAssignments, channels, platformConnections, spaces } from '../db/index.js';
import {
  addTestMember,
  removeTestOrg,
  signUpTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

let org: TestOrg;
let operator: TestMember;
let viewer: TestMember;
let otherSpaceId = '';
let ownChannel = '';
let theirChannel = '';
const extra: string[] = [];

async function channelIn(connectionId: string, name: string, spaceId: string) {
  const db = getDb();
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connectionId, platform: 'slack', externalId: name, name })
    .returning({ id: channels.id });
  await addChannelAudiences(db, ch!.id, [await testAudienceId(org.orgId)]);
  await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId, assignedBy: org.userId });
  return ch!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('placement-role');
  const db = getDb();
  const [other] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Other team', createdBy: org.userId })
    .returning({ id: spaces.id });
  otherSpaceId = other!.id;
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  ownChannel = await channelIn(conn!.id, 'own', org.spaceId);
  theirChannel = await channelIn(conn!.id, 'theirs', otherSpaceId);
  operator = await addTestMember(org, 'placement-role-operator', 'space_operator');
  viewer = await addTestMember(org, 'placement-role-viewer', 'space_viewer');
}, 120_000);

afterAll(async () => {
  await getDb()
    .delete(channelSpaceAssignments)
    .where(inArray(channelSpaceAssignments.channelId, [ownChannel, theirChannel, ...extra]));
  await operator.remove();
  await viewer.remove();
  await removeTestOrg(org);
}, 60_000);

describe('POST /api/channels/:id/spaces', () => {
  it('refuses a Space the caller does not run', async () => {
    const res = await operator.call('POST', `/api/channels/${ownChannel}/spaces`, { spaceId: otherSpaceId });
    expect(res.status).toBe(403);
  });

  it('refuses a channel that sits in a Space the caller does not run', async () => {
    const res = await operator.call('POST', `/api/channels/${theirChannel}/spaces`, { spaceId: org.spaceId });
    expect(res.status).toBe(403);
  });

  it('refuses a Viewer', async () => {
    const res = await viewer.call('POST', `/api/channels/${ownChannel}/spaces`, { spaceId: org.spaceId });
    expect(res.status).toBe(403);
  });

  it('lets an Operator place a channel they run into a Space they run', async () => {
    const db = getDb();
    const [conn] = await db
      .select({ id: platformConnections.id })
      .from(platformConnections)
      .where(eq(platformConnections.orgId, org.orgId));
    const [ch] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'free', name: 'free' })
      .returning({ id: channels.id });
    extra.push(ch!.id);
    const res = await operator.call('POST', `/api/channels/${ch!.id}/spaces`, {
      spaceId: org.spaceId,
      audiences: ['Partners'],
    });
    expect(res.status).toBe(201);
    expect((await operator.call('DELETE', `/api/channels/${ch!.id}/spaces/${org.spaceId}`)).status).toBe(200);
  });

  it('lets an Org Owner place any channel in any Space', async () => {
    const res = await org.call('POST', `/api/channels/${theirChannel}/spaces`, { spaceId: org.spaceId });
    expect(res.status).toBe(201);
  });
});

describe('DELETE /api/channels/:id/spaces/:spaceId', () => {
  it('lets an Org Owner take a channel out of a Space', async () => {
    const res = await org.call('DELETE', `/api/channels/${theirChannel}/spaces/${org.spaceId}`);
    expect(res.status).toBe(200);
  });

  it('refuses a Viewer, and an Operator of another Space', async () => {
    expect((await viewer.call('DELETE', `/api/channels/${ownChannel}/spaces/${org.spaceId}`)).status).toBe(403);
    expect((await operator.call('DELETE', `/api/channels/${theirChannel}/spaces/${otherSpaceId}`)).status).toBe(403);
  });
});
