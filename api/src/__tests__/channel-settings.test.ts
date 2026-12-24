/** Who may change a channel's Live or Test setting and its partner link. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { addChannelAudiences } from '../repositories/audiences.js';
import { channelSpaceAssignments, channels, partners, platformConnections, spaces } from '../db/index.js';
import {
  addTestMember,
  createTestPartner,
  removeTestOrg,
  signUpTestOrg,
  testAudienceId,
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
  await addChannelAudiences(db, channelId, [await testAudienceId(org.orgId)]);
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

describe('linking a partner', () => {
  it('refuses a partner of another Space of the organisation, and a removed partner', async () => {
    const db = getDb();
    const [space2] = await db
      .insert(spaces)
      .values({ orgId: org.orgId, name: 'Second', createdBy: org.userId })
      .returning({ id: spaces.id });
    const [elsewhere] = await db
      .insert(partners)
      .values({ orgId: org.orgId, spaceId: space2!.id, name: 'Elsewhere' })
      .returning({ id: partners.id });
    const [gone] = await db
      .insert(partners)
      .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'Gone', meta: { suppressed: true } })
      .returning({ id: partners.id });
    expect((await patch(org.call, { partnerId: elsewhere!.id })).status).toBe(404);
    expect((await patch(org.call, { partnerId: gone!.id })).status).toBe(404);

    const tags = await members['space_viewer']!.call('GET', `/api/partners/tags?spaceId=${space2!.id}`);
    expect(tags.status).toBe(404);
    const linkable = await members['space_viewer']!.call('GET', `/api/partners/${elsewhere!.id}/linkable-channels`);
    expect(linkable.status).toBe(404);
  });
});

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

  it('known gap, backlog #528: any member can still change the other fields', async () => {
    expect((await patch(members['space_viewer']!.call, { name: 'renamed' })).status).toBe(200);
  });
});
