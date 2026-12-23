/** A removed channel leaves lists, counts and the picker, but its history stays. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { listChannelsPage } from '../repositories/channel-list.js';
import {
  countChannelsByEnv,
  countOrgChannelsAmong,
  listLiveChannelExternalIds,
  orgHasChannels,
  upsertChannel,
} from '../repositories/channels.js';
import { listConnectionChannelsPage } from '../repositories/connection-channels.js';
import { externalIdsOfConnection } from '../services/connection-channels.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let connectionId: string;
let keptId: string;
let removedId: string;

beforeAll(async () => {
  org = await signUpTestOrg('chremoved');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'W', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  const make = async (externalId: string, removedAt?: Date) => {
    const [row] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: connectionId,
        platform: 'slack',
        externalId,
        name: externalId,
        removedAt,
      })
      .returning({ id: channels.id });
    return row!.id;
  };
  keptId = await make('kept');
  removedId = await make('gone', new Date('2026-12-20T10:00:00Z'));
}, 30_000);

afterAll(() => removeTestOrg(org));

describe('a removed channel', () => {
  it('is left out of the organisation list, the card, the counts and the picker', async () => {
    const db = getDb();
    expect((await listChannelsPage(db, org.orgId, { scope: null }, { limit: 50 })).rows.map((c) => c.id)).toEqual([
      keptId,
    ]);
    expect(
      (await listConnectionChannelsPage(db, org.orgId, connectionId, { limit: 50 })).rows.map((c) => c.id),
    ).toEqual([keptId]);
    expect(await countChannelsByEnv(db, org.orgId, 'live')).toBe(1);
    expect(await externalIdsOfConnection(db, org.orgId, connectionId)).toEqual(['kept']);
    expect((await listLiveChannelExternalIds(db, org.orgId, 'slack')).map((c) => c.externalId)).toEqual(['kept']);
    expect(await countOrgChannelsAmong(db, org.orgId, [keptId, removedId])).toBe(1);
  });

  it('does not count as a channel when it is the only one', async () => {
    const db = getDb();
    await db.update(channels).set({ removedAt: new Date() }).where(eq(channels.id, keptId));
    expect(await orgHasChannels(db, org.orgId)).toBe(false);
    await db.update(channels).set({ removedAt: null }).where(eq(channels.id, keptId));
  });

  it('stays removed when a background sync upserts it', async () => {
    const db = getDb();
    const same = await upsertChannel(
      db,
      {
        orgId: org.orgId,
        platformConnectionId: connectionId,
        platform: 'slack',
        externalId: 'gone',
        name: 'gone',
      },
      { audienceIds: [await testAudienceId(org.orgId)] },
    );
    expect(same.id).toBe(removedId);
    expect((await listChannelsPage(db, org.orgId, { scope: null }, { limit: 50 })).rows.length).toBe(1);
  });

  it('comes back, with the same id, when it is added again', async () => {
    const db = getDb();
    const back = await upsertChannel(
      db,
      { orgId: org.orgId, platformConnectionId: connectionId, platform: 'slack', externalId: 'gone', name: 'gone' },
      { revive: true, audienceIds: [await testAudienceId(org.orgId)] },
    );
    expect(back.id).toBe(removedId);
    expect(back.removedAt).toBeNull();
    expect((await listChannelsPage(db, org.orgId, { scope: null }, { limit: 50 })).rows.length).toBe(2);
  });
});
