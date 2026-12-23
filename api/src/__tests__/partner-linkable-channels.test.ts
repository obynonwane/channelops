/** The channels a partner could be linked to. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channelSpaceAssignments, channels, platformConnections } from '../db/index.js';
import { createTestPartner, removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let partnerId = '';
let otherPartnerId = '';
const ids: Record<string, string> = {};

type Page = { channels: { id: string; name: string; platform: string }[]; nextCursor: string | null };
const read = async (query = '', id = partnerId, o: TestOrg = org) => {
  const res = await o.call('GET', `/api/partners/${id}/linkable-channels${query}`);
  return { status: res.status, body: (await res.json()) as Page };
};

beforeAll(async () => {
  org = await signUpTestOrg('linkable');
  other = await signUpTestOrg('linkable-other');
  partnerId = await createTestPartner(org);
  otherPartnerId = await createTestPartner(other);
  const db = getDb();
  const make = async (o: TestOrg, name: string, extra: Record<string, unknown> = {}, assigned = true) => {
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: o.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
      .returning({ id: platformConnections.id });
    const [ch] = await db
      .insert(channels)
      .values({ orgId: o.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: name, name, ...extra })
      .returning({ id: channels.id });
    if (assigned)
      await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId: o.spaceId, assignedBy: o.userId });
    ids[name] = ch!.id;
  };
  await make(org, 'alpha');
  await make(org, 'Beta');
  await make(org, 'linked', { partnerId });
  await make(org, 'removed', { removedAt: new Date() });
  await make(org, 'elsewhere', {}, false);
  await make(other, 'foreign');
}, 120_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/partners/:id/linkable-channels', () => {
  it("lists this Space's live channels that have no partner, in name order", async () => {
    const { status, body } = await read();
    expect(status).toBe(200);
    expect(body.channels.map((c) => c.name)).toEqual(['alpha', 'Beta']);
  });

  it('pages with a cursor, once each', async () => {
    const first = await read('?limit=1');
    expect(first.body.channels.map((c) => c.name)).toEqual(['alpha']);
    const next = await read(`?limit=1&cursor=${encodeURIComponent(first.body.nextCursor ?? '')}`);
    expect(next.body.channels.map((c) => c.name)).toEqual(['Beta']);
    expect(next.body.nextCursor).toBeNull();
  });

  it("answers not found for another organisation's partner and never lists its channels", async () => {
    expect((await read('', otherPartnerId)).status).toBe(404);
    expect((await read()).body.channels.map((c) => c.id)).not.toContain(ids['foreign']);
  });
});
