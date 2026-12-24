/** A test channel needs no audience; a live channel still does (ADR 0032). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channelAudiences, channels, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { addChannelRoutes } from './helpers/add-channel-routes.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

const REFUSAL = 'Pick an audience for this channel.';
const LIVE_FIRST = 'Pick an audience before making this channel live.';

let org: TestOrg;
let connectionId: string;

vi.mock('../lib/safe-fetch.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/safe-fetch.js')>()),
  safeFetch: vi.fn().mockRejectedValue(new Error('no network in tests')),
}));

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
  org = await signUpTestOrg('testnoaud');
  const [c] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = c!.id;
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await removeTestOrg(org);
});

const newChannel = (env: 'live' | 'test', audienceIds?: string[]) =>
  upsertChannel(
    getDb(),
    {
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'slack',
      externalId: `C${Math.random()}`,
      name: `ch-${Math.random().toString(36).slice(2, 7)}`,
      env,
    },
    audienceIds === undefined ? undefined : { audienceIds },
  );

const audiencesOf = async (channelId: string) =>
  (await getDb().select().from(channelAudiences).where(eq(channelAudiences.channelId, channelId))).length;

describe('every add-channel route takes Live or Test', () => {
  it.each(addChannelRoutes)(
    '%s with env test and no audience is not refused for the audience',
    async (_n, path, body) => {
      const res = await org.call('POST', path, { ...body, env: 'test' });
      expect(await res.text()).not.toContain(REFUSAL);
    },
  );

  it.each(addChannelRoutes)('%s with env live and no audience is still refused', async (_n, path, body) => {
    const res = await org.call('POST', path, { ...body, env: 'live' });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(REFUSAL);
  });

  it.each(addChannelRoutes)('%s refuses an env that is not live or test', async (_n, path, body) => {
    const res = await org.call('POST', path, { ...body, env: 'staging', audiences: ['A'] });
    expect(res.status).toBe(400);
  });
});

describe('upsertChannel', () => {
  it('creates a test channel with no audience and no audience rows', async () => {
    const row = await newChannel('test');
    expect(row.env).toBe('test');
    expect(await audiencesOf(row.id)).toBe(0);
  });

  it('still refuses a live channel with no audience', async () => {
    await expect(newChannel('live')).rejects.toThrow(REFUSAL);
    await expect(newChannel('live', [])).rejects.toThrow(REFUSAL);
  });
});

describe('changing the audiences of a channel', () => {
  it('allows an empty list for a test channel and refuses one for a live channel', async () => {
    const audience = await testAudienceId(org.orgId, 'Validators');
    const test = await newChannel('test', [audience]);
    const live = await newChannel('live', [audience]);
    expect((await org.call('PUT', `/api/channels/${test.id}/audiences`, { audienceIds: [] })).status).toBe(200);
    expect(await audiencesOf(test.id)).toBe(0);
    const refused = await org.call('PUT', `/api/channels/${live.id}/audiences`, { audienceIds: [] });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain(REFUSAL);
  });
});

describe('making a channel live or test', () => {
  it('keeps the audiences when a live channel becomes a test channel', async () => {
    const audience = await testAudienceId(org.orgId, 'Exchanges');
    const live = await newChannel('live', [audience]);
    expect((await org.call('PATCH', `/api/channels/${live.id}`, { env: 'test' })).status).toBe(200);
    expect(await audiencesOf(live.id)).toBe(1);
  });

  it('asks for an audience when a test channel with none becomes live', async () => {
    const test = await newChannel('test');
    const refused = await org.call('PATCH', `/api/channels/${test.id}`, { env: 'live' });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain(LIVE_FIRST);
    const [still] = await getDb().select().from(channels).where(eq(channels.id, test.id));
    expect(still?.env).toBe('test');
  });

  it('makes it live and gives it the audience in one request', async () => {
    const test = await newChannel('test');
    const ok = await org.call('PATCH', `/api/channels/${test.id}`, { env: 'live', audiences: ['RPC'] });
    expect(ok.status).toBe(200);
    const [now] = await getDb().select().from(channels).where(eq(channels.id, test.id));
    expect(now?.env).toBe('live');
    expect(await audiencesOf(test.id)).toBe(1);
  });

  it('needs no audience in the request when the channel already has one', async () => {
    const audience = await testAudienceId(org.orgId, 'Partners');
    const test = await newChannel('test', [audience]);
    expect((await org.call('PATCH', `/api/channels/${test.id}`, { env: 'live' })).status).toBe(200);
  });
});

describe('audience counts and deleting an audience', () => {
  it('counts live channels only, and lets an audience that only a test channel uses be deleted', async () => {
    const only = await testAudienceId(org.orgId, 'Only for tests');
    await newChannel('test', [only]);
    const listed = (await (await org.call('GET', '/api/audiences')).json()) as {
      audiences: { id: string; channelCount: number }[];
    };
    expect(listed.audiences.find((a) => a.id === only)?.channelCount).toBe(0);
    expect((await org.call('DELETE', `/api/audiences/${only}`)).status).toBe(200);
  });
});

describe('a Space with an audienceless test channel', () => {
  it('lists it, picks it, counts it, and leaves it out of one-per-audience', async () => {
    const audience = await testAudienceId(org.orgId, 'Everyone else');
    const live = await newChannel('live', [audience]);
    const test = await newChannel('test');
    for (const row of [live, test]) {
      await org.call('POST', `/api/channels/${row.id}/spaces`, { spaceId: org.spaceId });
    }
    const listed = (await (await org.call('GET', '/api/channels')).json()) as {
      channels: { id: string; audiences: unknown[] }[];
    };
    expect(listed.channels.find((c) => c.id === test.id)?.audiences).toEqual([]);

    const picked = (await (await org.call('GET', `/api/channels/pick?spaceId=${org.spaceId}&env=test`)).json()) as {
      channels: { id: string }[];
    };
    expect(picked.channels.map((c) => c.id)).toContain(test.id);

    const summary = (await (await org.call('GET', `/api/channels/summary?spaceId=${org.spaceId}&env=test`)).json()) as {
      total: number;
    };
    expect(summary.total).toBeGreaterThanOrEqual(1);

    const onePer = (await (
      await org.call('GET', `/api/channels/one-per-audience?spaceId=${org.spaceId}&env=live`)
    ).json()) as {
      channels?: { id: string }[];
    };
    expect(JSON.stringify(onePer)).not.toContain(test.id);
  });
});

describe('adding a channel that already exists', () => {
  it('refuses a different Live or Test choice instead of ignoring it', async () => {
    const audience = await testAudienceId(org.orgId, 'Again');
    const live = await newChannel('live', [audience]);
    await expect(
      upsertChannel(
        getDb(),
        {
          orgId: org.orgId,
          platformConnectionId: connectionId,
          platform: 'slack',
          externalId: live.externalId,
          name: live.name,
          env: 'test',
        },
        { audienceIds: [] },
      ),
    ).rejects.toThrow('already added as live');
  });

  it('keeps the existing choice on a bulk sync that asks for the other one', async () => {
    const test = await newChannel('test');
    const again = await upsertChannel(
      getDb(),
      {
        orgId: org.orgId,
        platformConnectionId: connectionId,
        platform: 'slack',
        externalId: test.externalId,
        name: test.name,
        env: 'live',
      },
      { audienceIds: [], keepEnv: true },
    );
    expect(again.env).toBe('test');
  });

  it('does not touch the choice on a sync that names no audiences', async () => {
    const test = await newChannel('test');
    const again = await upsertChannel(getDb(), {
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'slack',
      externalId: test.externalId,
      name: test.name,
      env: 'live',
    });
    expect(again.env).toBe('test');
  });
});

describe('audiences on a channel update', () => {
  it('are refused unless they are given to make a test channel live', async () => {
    const audience = await testAudienceId(org.orgId, 'Ignored');
    const live = await newChannel('live', [audience]);
    const res = await org.call('PATCH', `/api/channels/${live.id}`, { audiences: ['Validators'] });
    expect(res.status).toBe(400);
  });
});
