/** GET /api/channels?connectionId= lists the channels a bot reaches, at home or through another link (ADR 0033). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channelSpaceAssignments, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { linkChannelToConnection } from '../repositories/channel-connections.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let home: string;
let second: string;
const channelIds: Record<string, string> = {};

const bot = async (name: string) =>
  (
    await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'telegram', name, status: 'active', meta: { sharedBot: false } })
      .returning({ id: platformConnections.id })
  )[0]!.id;

const names = async (connectionId: string) =>
  (
    (await (await org.call('GET', `/api/channels?connectionId=${connectionId}`)).json()) as {
      channels: { name: string }[];
    }
  ).channels
    .map((c) => c.name)
    .sort();

beforeAll(async () => {
  org = await signUpTestOrg('bybot');
  home = await bot('@Home');
  second = await bot('@Second');
  const audience = await testAudienceId(org.orgId);
  for (const [name, conn] of [
    ['only-home', home],
    ['both', home],
    ['only-second', second],
  ] as const) {
    const ch = await upsertChannel(
      getDb(),
      { orgId: org.orgId, platformConnectionId: conn, platform: 'telegram', externalId: `-${name}`, name, env: 'live' },
      { audienceIds: [audience] },
    );
    channelIds[name] = ch.id;
    await getDb()
      .insert(channelSpaceAssignments)
      .values({ channelId: ch.id, spaceId: org.spaceId, isPrimary: true, assignedBy: org.userId })
      .onConflictDoNothing();
  }
  await linkChannelToConnection(getDb(), { orgId: org.orgId, channelId: channelIds['both']!, connectionId: second });
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('channels of one bot', () => {
  it('lists the channels it is home to and the ones it was also linked to', async () => {
    expect(await names(home)).toEqual(['both', 'only-home']);
    expect(await names(second)).toEqual(['both', 'only-second']);
  });

  it('lists nothing for a bot of no channel, and refuses a value that is not an id', async () => {
    expect(await names('00000000-0000-4000-8000-000000000000')).toEqual([]);
    expect((await org.call('GET', '/api/channels?connectionId=nope')).status).toBe(400);
  });
});
