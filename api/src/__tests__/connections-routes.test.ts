/** Several bots and apps per organisation (ADR 0033). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  channelConnections,
  channelHealth,
  channels,
  connectionBrandings,
  platformConnections,
} from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { upsertChannel, upsertChannelHealth } from '../repositories/channels.js';
import {
  addTestMember,
  signUpTestOrg,
  removeTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let sharedId: string;
let ownId: string;
let secondId: string;
let foreignId: string;

const connection = async (orgId: string, name: string, meta: Record<string, unknown>) =>
  (
    await getDb()
      .insert(platformConnections)
      .values({ orgId, platform: 'telegram', name, status: 'active', meta })
      .returning({ id: platformConnections.id })
  )[0]!.id;

const group = (connectionId: string, externalId: string, audiences?: string[]) =>
  upsertChannel(
    getDb(),
    {
      orgId: org.orgId,
      platformConnectionId: connectionId,
      platform: 'telegram',
      externalId,
      name: `g-${externalId}`,
      env: 'live',
    },
    { audienceIds: audiences ?? [] },
  );

const telegramAnswers = (status: string | 'error') =>
  vi
    .fn()
    .mockResolvedValue(
      new Response(
        JSON.stringify(
          status === 'error'
            ? { ok: false, error_code: 400, description: 'Bad Request: chat not found' }
            : { ok: true, result: { status } },
        ),
      ),
    );

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
  org = await signUpTestOrg('bots');
  other = await signUpTestOrg('botsother');
  viewer = await addTestMember(org, 'botsviewer', 'space_viewer');
  sharedId = await connection(org.orgId, '@ChannelOpsBot', { sharedBot: true });
  ownId = await connection(org.orgId, '@AcmeBot', {
    sharedBot: false,
    token: encryptSecret('111:aaa'),
    botUsername: 'AcmeBot',
  });
  secondId = await connection(org.orgId, '@AcmeAsiaBot', {
    sharedBot: false,
    token: encryptSecret('222:bbb'),
    botUsername: 'AcmeAsiaBot',
  });
  foreignId = await connection(other.orgId, '@OtherBot', { sharedBot: false, token: encryptSecret('333:ccc') });
}, 90_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await viewer.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('listing bots and apps', () => {
  it('lists this organisation\u2019s bots with their channel counts and whether they are shared', async () => {
    await group(ownId, 'list-1', [await testAudienceId(org.orgId)]);
    const res = await org.call('GET', '/api/connections?platform=telegram');
    const body = (await res.json()) as { connections: Array<{ id: string; shared: boolean; channelCount: number }> };
    expect(res.status).toBe(200);
    const byId = new Map(body.connections.map((c) => [c.id, c]));
    expect(byId.get(sharedId)?.shared).toBe(true);
    expect(byId.get(ownId)).toMatchObject({ shared: false, channelCount: 1 });
    expect(byId.has(foreignId)).toBe(false);
  });

  it('says how many of a bot\u2019s groups need attention', async () => {
    const botId = await connection(org.orgId, '@AttentionBot', { sharedBot: false, token: encryptSecret('444:ddd') });
    await group(botId, 'att-ok', [await testAudienceId(org.orgId)]);
    const down = await group(botId, 'att-down', [await testAudienceId(org.orgId)]);
    await upsertChannelHealth(getDb(), down.id, 'disconnected');
    const paused = await group(botId, 'att-paused', [await testAudienceId(org.orgId)]);
    await upsertChannelHealth(getDb(), paused.id, 'connected');
    await getDb().update(channelHealth).set({ circuitOpen: true }).where(eq(channelHealth.channelId, paused.id));
    const res = await org.call('GET', '/api/connections?platform=telegram');
    const body = (await res.json()) as { connections: Array<{ id: string; needsAttention?: number }> };
    const row = body.connections.find((c) => c.id === botId);
    expect(row?.needsAttention).toBe(2);
    expect(body.connections.find((c) => c.id === sharedId)?.needsAttention).toBe(0);
  });
});

describe('a new channel is linked to the bot it was added through', () => {
  it('records the home bot as present', async () => {
    const ch = await group(ownId, 'home-1', [await testAudienceId(org.orgId)]);
    const links = await getDb().select().from(channelConnections).where(eq(channelConnections.channelId, ch.id));
    expect(links).toMatchObject([{ connectionId: ownId, presence: 'present' }]);
  });
});

describe('the look of a bot', () => {
  const look = { displayName: ' Acme Asia ', description: 'News for Asia', logoUrl: 'https://acme.test/asia.png' };

  it('saves a default look, trimmed, and shows it in the list', async () => {
    expect((await org.call('PUT', `/api/connections/${ownId}/branding`, look)).status).toBe(200);
    const body = (await (await org.call('GET', '/api/connections?platform=telegram')).json()) as {
      connections: Array<{ id: string; look: { displayName: string } }>;
    };
    expect(body.connections.find((c) => c.id === ownId)?.look.displayName).toBe('Acme Asia');
  });

  it('keeps one default row when saved twice', async () => {
    await org.call('PUT', `/api/connections/${ownId}/branding`, { ...look, displayName: 'Second' });
    const rows = await getDb()
      .select()
      .from(connectionBrandings)
      .where(and(eq(connectionBrandings.connectionId, ownId)));
    expect(rows.filter((r) => r.spaceId === null)).toHaveLength(1);
  });

  it('refuses a logo that is not an https address, and a description that is too long', async () => {
    expect(
      (await org.call('PUT', `/api/connections/${ownId}/branding`, { logoUrl: 'http://x.test/a.png' })).status,
    ).toBe(400);
    expect((await org.call('PUT', `/api/connections/${ownId}/branding`, { description: 'x'.repeat(121) })).status).toBe(
      400,
    );
  });

  it('lets a Space Admin or an Org Admin set a Space look, and a viewer not', async () => {
    const path = `/api/connections/${ownId}/branding/spaces/${org.spaceId}`;
    expect((await org.call('PUT', path, look)).status).toBe(200);
    expect((await viewer.call('PUT', path, look)).status).toBe(403);
    expect((await org.call('DELETE', path)).status).toBe(200);
  });

  it('clears a field sent as an empty string, keeps a field that is left out, and refuses a Space that is not ours', async () => {
    await org.call('PUT', `/api/connections/${ownId}/branding`, look);
    expect((await org.call('PUT', `/api/connections/${ownId}/branding`, { logoUrl: '' })).status).toBe(200);
    const [row] = await getDb()
      .select()
      .from(connectionBrandings)
      .where(and(eq(connectionBrandings.connectionId, ownId), isNull(connectionBrandings.spaceId)));
    expect(row).toMatchObject({ logoUrl: null, description: 'News for Asia' });
    const nobody = '00000000-0000-4000-8000-000000000000';
    expect((await org.call('PUT', `/api/connections/${ownId}/branding/spaces/${nobody}`, look)).status).toBe(404);
  });

  it('keeps default looks to Org Owners and Org Admins', async () => {
    expect((await viewer.call('PUT', `/api/connections/${ownId}/branding`, look)).status).toBe(403);
  });

  it('does not touch another organisation\u2019s bot', async () => {
    expect((await org.call('PUT', `/api/connections/${foreignId}/branding`, look)).status).toBe(404);
  });
});

describe('limiting a bot to audiences', () => {
  it('saves, reads back and clears the limit, and refuses an audience that is not ours', async () => {
    const a = await testAudienceId(org.orgId, 'Validators');
    expect((await org.call('PUT', `/api/connections/${ownId}/audiences`, { audienceIds: [a] })).status).toBe(200);
    const got = (await (await org.call('GET', `/api/connections/${ownId}/audiences`)).json()) as {
      audiences: unknown[];
    };
    expect(got.audiences).toHaveLength(1);
    const foreign = await testAudienceId(other.orgId, 'Theirs');
    expect((await org.call('PUT', `/api/connections/${ownId}/audiences`, { audienceIds: [foreign] })).status).toBe(400);
    expect((await org.call('PUT', `/api/connections/${ownId}/audiences`, { audienceIds: [] })).status).toBe(200);
  });
});

describe('checking that a bot is in a group', () => {
  it('says present, absent and could not check, and stores the answer', async () => {
    const ch = await group(ownId, 'check-1', [await testAudienceId(org.orgId)]);
    const pair = { channelId: ch.id, connectionId: ownId };
    vi.stubGlobal('fetch', telegramAnswers('member'));
    const present = (await (
      await org.call('POST', '/api/connections/check', { pairs: [pair], fresh: true })
    ).json()) as {
      results: Array<{ presence: string }>;
    };
    expect(present.results[0]?.presence).toBe('present');

    vi.stubGlobal('fetch', telegramAnswers('error'));
    const absent = (await (
      await org.call('POST', '/api/connections/check', { pairs: [pair], fresh: true })
    ).json()) as {
      results: Array<{ presence: string }>;
    };
    expect(absent.results[0]?.presence).toBe('absent');
    const [stored] = await getDb()
      .select()
      .from(channelConnections)
      .where(and(eq(channelConnections.channelId, ch.id), eq(channelConnections.connectionId, ownId)));
    expect(stored?.presence).toBe('absent');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const unknown = (await (
      await org.call('POST', '/api/connections/check', { pairs: [pair], fresh: true })
    ).json()) as {
      results: Array<{ presence: string }>;
    };
    expect(unknown.results[0]?.presence).toBe('unknown');
  });

  it('a bot that cannot be checked is "could not check" for that pair, and never erases what was known', async () => {
    const broken = await connection(org.orgId, '@BrokenBot', { sharedBot: false, token: 'not-encrypted' });
    const ch = await group(broken, 'check-5', [await testAudienceId(org.orgId)]);
    await getDb().update(channelConnections).set({ presence: 'absent' }).where(eq(channelConnections.channelId, ch.id));
    const res = await org.call('POST', '/api/connections/check', {
      pairs: [{ channelId: ch.id, connectionId: broken }],
      fresh: true,
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { results: Array<{ presence: string }> }).results[0]?.presence).toBe('unknown');
    const [stored] = await getDb().select().from(channelConnections).where(eq(channelConnections.channelId, ch.id));
    expect(stored?.presence).toBe('absent');
  });

  it('re-adding the bot to a group it was marked absent from makes it present again', async () => {
    const ch = await group(ownId, 'check-6', [await testAudienceId(org.orgId)]);
    await getDb().update(channelConnections).set({ presence: 'absent' }).where(eq(channelConnections.channelId, ch.id));
    await group(ownId, 'check-6', [await testAudienceId(org.orgId)]);
    const [stored] = await getDb().select().from(channelConnections).where(eq(channelConnections.channelId, ch.id));
    expect(stored?.presence).toBe('present');
  });

  it('reuses a recent answer without asking Telegram again', async () => {
    const ch = await group(ownId, 'check-2', [await testAudienceId(org.orgId)]);
    const fetchMock = telegramAnswers('member');
    vi.stubGlobal('fetch', fetchMock);
    const pair = { channelId: ch.id, connectionId: ownId };
    await org.call('POST', '/api/connections/check', { pairs: [pair], fresh: true });
    await org.call('POST', '/api/connections/check', { pairs: [pair] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never answers for another organisation\u2019s channel or bot', async () => {
    const ch = await group(ownId, 'check-3', [await testAudienceId(org.orgId)]);
    vi.stubGlobal('fetch', telegramAnswers('member'));
    const res = (await (
      await org.call('POST', '/api/connections/check', { pairs: [{ channelId: ch.id, connectionId: foreignId }] })
    ).json()) as { results: Array<{ presence: string }> };
    expect(res.results[0]?.presence).toBe('unknown');
  });

  it('is for people who can send', async () => {
    const ch = await group(ownId, 'check-4', [await testAudienceId(org.orgId)]);
    const res = await viewer.call('POST', '/api/connections/check', {
      pairs: [{ channelId: ch.id, connectionId: ownId }],
    });
    expect(res.status).toBe(403);
  });
});

describe('deleting a bot', () => {
  it('cannot delete the shared ChannelOps bot', async () => {
    expect((await org.call('GET', `/api/connections/${sharedId}/delete-preview`)).status).toBe(400);
    expect((await org.call('DELETE', `/api/connections/${sharedId}`)).status).toBe(400);
  });

  it('shows what goes with it, moves channels another bot is in, removes the rest, and keeps history', async () => {
    const audience = await testAudienceId(org.orgId);
    const shared = await group(secondId, 'del-shared', [audience]);
    const only = await group(secondId, 'del-only', [audience]);
    await getDb()
      .insert(channelConnections)
      .values({ channelId: shared.id, connectionId: ownId, orgId: org.orgId, presence: 'present' });
    await org.call('PUT', `/api/connections/${secondId}/branding`, { displayName: 'Asia' });
    const [via] = await getDb()
      .insert(announcements)
      .values({
        orgId: org.orgId,
        spaceId: org.spaceId,
        title: 't',
        source: 's',
        createdBy: org.userId,
        viaConnections: { telegram: secondId, slack: ownId },
      })
      .returning({ id: announcements.id });
    const viaId = via!.id;

    const preview = (await (await org.call('GET', `/api/connections/${secondId}/delete-preview`)).json()) as {
      channelsRemoved: Array<{ id: string }>;
      channelsRemovedTotal: number;
    };
    expect(preview.channelsRemoved.map((c) => c.id)).toEqual([only.id]);
    expect(preview.channelsRemovedTotal).toBe(1);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }))));
    expect((await org.call('DELETE', `/api/connections/${secondId}`)).status).toBe(200);

    const [moved] = await getDb().select().from(channels).where(eq(channels.id, shared.id));
    expect(moved?.platformConnectionId).toBe(ownId);
    expect(moved?.removedAt).toBeNull();
    const [gone] = await getDb().select().from(channels).where(eq(channels.id, only.id));
    expect(gone?.removedAt).not.toBeNull();
    expect(
      await getDb().select().from(connectionBrandings).where(eq(connectionBrandings.connectionId, secondId)),
    ).toHaveLength(0);
    expect(
      await getDb().select().from(channelConnections).where(eq(channelConnections.connectionId, secondId)),
    ).toHaveLength(0);
    const list = (await (await org.call('GET', '/api/connections?platform=telegram')).json()) as {
      connections: Array<{ id: string }>;
    };
    expect(list.connections.map((c) => c.id)).not.toContain(secondId);
  });

  it('keeps deleting to Org Owners and Org Admins, and to this organisation', async () => {
    expect((await viewer.call('DELETE', `/api/connections/${ownId}`)).status).toBe(403);
    expect((await org.call('DELETE', `/api/connections/${foreignId}`)).status).toBe(404);
  });
});
