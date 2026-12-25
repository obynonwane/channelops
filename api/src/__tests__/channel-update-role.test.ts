/** Who may change a channel's name, replies setting, noise setting and audiences. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { addChannelAudiences } from '../repositories/audiences.js';
import { channelSpaceAssignments, channels, platformConnections } from '../db/index.js';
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
