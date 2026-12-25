/** Who may change a channel's name, replies setting, noise setting and audiences (the PATCH and the audiences PUT). Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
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
let channelId = '';
const members: Record<string, TestMember> = {};

const patch = (call: TestOrg['call'], body: unknown) => call('PATCH', `/api/channels/${channelId}`, body);

beforeAll(async () => {
  org = await signUpTestOrg('channel-update-role');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'c1', name: 'original' })
    .returning({ id: channels.id });
  channelId = ch!.id;
  await addChannelAudiences(db, channelId, [await testAudienceId(org.orgId)]);
  await db.insert(channelSpaceAssignments).values({ channelId, spaceId: org.spaceId, assignedBy: org.userId });
  for (const role of ['space_operator', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `channel-update-role-${role}`, role);
  }
}, 120_000);

afterAll(async () => {
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe('PATCH /api/channels/:id name, monitor, sendOnly and noiseThreshold', () => {
  const changes = [{ name: 'renamed' }, { monitor: true }, { sendOnly: true }, { noiseThreshold: 'strict' }];

  it.each(['space_viewer', 'space_drafter'] as const)('refuses a %s of the channel’s Space', async (role) => {
    for (const body of changes) {
      expect((await patch(members[role]!.call, body)).status).toBe(403);
    }
  });

  it('lets a Space Operator and the Org Owner change them', async () => {
    expect((await patch(members['space_operator']!.call, { name: 'by operator' })).status).toBe(200);
    expect((await patch(org.call, { name: 'by owner' })).status).toBe(200);
  });
});

describe('the audiences of a channel', () => {
  it.each(['space_viewer', 'space_drafter'] as const)('cannot be changed by a %s', async (role) => {
    const audienceIds = [await testAudienceId(org.orgId)];
    expect((await members[role]!.call('PUT', `/api/channels/${channelId}/audiences`, { audienceIds })).status).toBe(
      403,
    );
    expect((await patch(members[role]!.call, { audiences: ['Everyone'] })).status).toBe(403);
  });

  it('can be changed by an Operator of the channel’s Space, and not by an Operator of another one', async () => {
    const audienceIds = [await testAudienceId(org.orgId)];
    expect(
      (await members['space_operator']!.call('PUT', `/api/channels/${channelId}/audiences`, { audienceIds })).status,
    ).toBe(200);
    const db = getDb();
    const [other] = await db
      .insert(spaces)
      .values({ orgId: org.orgId, name: 'Elsewhere', createdBy: org.userId })
      .returning({ id: spaces.id });
    const [conn] = await db
      .select({ id: platformConnections.id })
      .from(platformConnections)
      .where(eq(platformConnections.orgId, org.orgId));
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: 'c2',
        name: 'elsewhere',
      })
      .returning({ id: channels.id });
    await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId: other!.id, assignedBy: org.userId });
    const res = await members['space_operator']!.call('PATCH', `/api/channels/${ch!.id}`, { name: 'taken' });
    expect(res.status).toBe(403);
    await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.channelId, ch!.id));
  });
});
