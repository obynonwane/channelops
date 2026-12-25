/** Channels two organisations share: the flag, the cross-organisation lookup and the Telegram link notice. Requires a live DATABASE_URL. */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';

vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({ json: async () => ({ ok: true, result: { id: 1, username: 'TestBot' } }) })),
);

import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { listConnectionChannelsPage } from '../repositories/connection-channels.js';
import { markChatSharedIfUsedElsewhere } from '../repositories/shared-chats.js';
import { addTelegramChannel, createInviteSession, handleStartCommand } from '../services/telegram-connector.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

let a: TestOrg;
let b: TestOrg;
let audA: string;
let audB: string;
const CHAT = `-100${Date.now()}`;
const LONE = `-200${Date.now()}`;

async function connection(orgId: string) {
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: 'T', status: 'active', meta: { sharedBot: true } })
    .returning({ id: platformConnections.id });
  return conn!.id;
}
const flag = async (orgId: string, chat: string) =>
  (await getDb().select().from(channels).where(eq(channels.orgId, orgId)).limit(10)).find((c) => c.externalId === chat)
    ?.isShared;

beforeAll(async () => {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
  a = await signUpTestOrg('sharedA');
  b = await signUpTestOrg('sharedB');
  audA = await testAudienceId(a.orgId);
  audB = await testAudienceId(b.orgId);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(a);
  await removeTestOrg(b);
});

describe('the shared flag', () => {
  it('is stored when a channel is imported as shared, and refreshed on the next import', async () => {
    const db = getDb();
    const base = { orgId: a.orgId, platformConnectionId: await connection(a.orgId), platform: 'telegram' as const };
    const first = await upsertChannel(
      db,
      { ...base, externalId: 'S1', name: 's', isShared: true },
      { audienceIds: [audA] },
    );
    expect(first.isShared).toBe(true);
    const again = await upsertChannel(
      db,
      { ...base, externalId: 'S1', name: 's', isShared: false },
      { audienceIds: [audA] },
    );
    expect(again.isShared).toBe(false);
  });

  it('shows on the connection summary the Slack and Telegram cards read', async () => {
    const db = getDb();
    const connectionId = await connection(a.orgId);
    await upsertChannel(
      db,
      {
        orgId: a.orgId,
        platformConnectionId: connectionId,
        platform: 'telegram',
        externalId: 'S3',
        name: 's',
        isShared: true,
      },
      { audienceIds: [audA] },
    );
    const { rows } = await listConnectionChannelsPage(db, a.orgId, connectionId, { limit: 50 });
    expect(rows.map((c) => c.isShared)).toEqual([true]);
  });

  it('is left alone by an upsert that does not say', async () => {
    const db = getDb();
    const base = { orgId: a.orgId, platformConnectionId: await connection(a.orgId), platform: 'telegram' as const };
    await upsertChannel(db, { ...base, externalId: 'S2', name: 's', isShared: true }, { audienceIds: [audA] });
    const again = await upsertChannel(db, { ...base, externalId: 'S2', name: 's2' }, { audienceIds: [audA] });
    expect(again.isShared).toBe(true);
  });
});

describe('a chat two organisations use', () => {
  it('marks every channel for the chat shared when a second organisation links it, and says so', async () => {
    const db = getDb();
    await upsertChannel(
      db,
      {
        orgId: a.orgId,
        platformConnectionId: await connection(a.orgId),
        platform: 'telegram',
        externalId: CHAT,
        name: 'Shared group',
      },
      { audienceIds: [audA] },
    );
    expect(await markChatSharedIfUsedElsewhere(db, a.orgId, 'telegram', CHAT)).toBe(false);
    expect(await flag(a.orgId, CHAT)).toBe(false);

    await upsertChannel(
      db,
      {
        orgId: b.orgId,
        platformConnectionId: await connection(b.orgId),
        platform: 'telegram',
        externalId: CHAT,
        name: 'Shared group',
      },
      { audienceIds: [audB] },
    );
    expect(await markChatSharedIfUsedElsewhere(db, b.orgId, 'telegram', CHAT)).toBe(true);
    expect(await flag(a.orgId, CHAT)).toBe(true);
    expect(await flag(b.orgId, CHAT)).toBe(true);
  });

  it('does not mark a chat only one organisation uses', async () => {
    const db = getDb();
    await upsertChannel(
      db,
      {
        orgId: a.orgId,
        platformConnectionId: await connection(a.orgId),
        platform: 'telegram',
        externalId: LONE,
        name: 'Own group',
      },
      { audienceIds: [audA] },
    );
    expect(await markChatSharedIfUsedElsewhere(db, a.orgId, 'telegram', LONE)).toBe(false);
    expect(await flag(a.orgId, LONE)).toBe(false);
  });
});

describe('linking a Telegram group another customer already uses', () => {
  it('tells the linking customer, without naming the other one', async () => {
    const group = `-300${Date.now()}`;
    const db = getDb();
    await handleStartCommand(
      db,
      createInviteSession(a.orgId, null, null, a.userId, [audA]),
      group,
      'Binance and Polygon',
    );
    const code = createInviteSession(b.orgId, null, null, b.userId, [audB]);
    await handleStartCommand(db, code, group, 'Binance and Polygon');

    const res = await b.call('GET', `/api/connectors/telegram/pending/${code}`);
    const body = (await res.json()) as { detected: boolean; sharedWithOthers: boolean };
    expect(body.detected).toBe(true);
    expect(body.sharedWithOthers).toBe(true);
    expect(JSON.stringify(body)).not.toContain(a.orgId);

    expect(await flag(a.orgId, group)).toBe(true);
  });

  it('refuses a chat id another customer already uses, since a chat id alone does not show who is in the group', async () => {
    const group = `-500${Date.now()}`;
    const db = getDb();
    await addTelegramChannel(db, a.orgId, {
      chatId: group,
      chatName: 'Manual group',
      env: 'live',
      audienceIds: [audA],
      spaceId: a.spaceId,
      assignedBy: a.userId,
    });
    await expect(
      addTelegramChannel(db, b.orgId, {
        chatId: group,
        chatName: 'Manual group',
        env: 'live',
        audienceIds: [audB],
        spaceId: b.spaceId,
        assignedBy: b.userId,
      }),
    ).rejects.toThrow(/invite code/i);
    expect(await flag(b.orgId, group)).toBeUndefined();
  });

  it('reports not shared for a group nobody else uses', async () => {
    const group = `-400${Date.now()}`;
    const code = createInviteSession(a.orgId, null, null, a.userId, [audA]);
    await handleStartCommand(getDb(), code, group, 'Own');
    const body = (await (await a.call('GET', `/api/connectors/telegram/pending/${code}`)).json()) as {
      sharedWithOthers: boolean;
    };
    expect(body.sharedWithOthers).toBe(false);
  });
});
