/** Who may change a channel's Live or Test setting and its partner link. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channelSpaceAssignments, channels, platformConnections } from '../db/index.js';
import {
  addTestMember,
  createTestPartner,
  removeTestOrg,
  signUpTestOrg,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

let org: TestOrg;
let channelId = '';
let partnerId = '';
const members: Record<string, TestMember> = {};

const patch = (call: TestOrg['call'], body: unknown) => call('PATCH', `/api/channels/${channelId}`, body);

beforeAll(async () => {
  org = await signUpTestOrg('channel-settings');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [ch] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'c1', name: 'c1' })
    .returning({ id: channels.id });
  channelId = ch!.id;
  await db.insert(channelSpaceAssignments).values({ channelId, spaceId: org.spaceId, assignedBy: org.userId });
  partnerId = await createTestPartner(org);
  for (const role of ['space_operator', 'space_drafter', 'space_viewer'] as const) {
    members[role] = await addTestMember(org, `channel-settings-${role}`, role);
  }
}, 120_000);

afterAll(async () => {
  for (const m of Object.values(members)) await m.remove();
  await removeTestOrg(org);
}, 60_000);

describe('PATCH /api/channels/:id env and partnerId', () => {
  it('lets the Org Owner make a channel a test channel and back', async () => {
    expect((await patch(org.call, { env: 'test' })).status).toBe(200);
    expect((await patch(org.call, { env: 'live' })).status).toBe(200);
  });

  it("lets a Space Operator of the channel's Space change it and link a partner", async () => {
    expect((await patch(members['space_operator']!.call, { env: 'test' })).status).toBe(200);
    expect((await patch(members['space_operator']!.call, { partnerId })).status).toBe(200);
    expect((await patch(members['space_operator']!.call, { partnerId: null })).status).toBe(200);
  });

  it.each(['space_drafter', 'space_viewer'])('refuses a %s in plain words', async (role) => {
    const res = await patch(members[role]!.call, { env: 'live' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe('You do not have access to change this channel.');
    expect((await patch(members[role]!.call, { partnerId })).status).toBe(403);
  });

  it('leaves the other fields as they are today', async () => {
    expect((await patch(members['space_viewer']!.call, { name: 'renamed' })).status).toBe(200);
  });
});
