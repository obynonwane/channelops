/**
 * Unit tests for the Discord connector service and routes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── Mock db/index helpers ────────────────────────────────────────────────────
/** The connector calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

vi.mock('../lib/oauth-state.js', () => ({
  generateOAuthState: vi.fn(() => 'mock-state'),
  verifyOAuthState: vi.fn(() => true),
}));

vi.mock('../db/index.js', () => ({}));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-discord-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn(),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-d-1' }),
}));

import {
  buildDiscordInstallUrl,
  exchangeDiscordCode,
  syncDiscordChannels,
  connectDiscordWebhook,
} from '../services/discord-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── buildDiscordInstallUrl ───────────────────────────────────────────────────

describe('buildDiscordInstallUrl', () => {
  beforeEach(() => {
    process.env['DISCORD_CLIENT_ID'] = 'test-client-id';
    process.env['DISCORD_CLIENT_SECRET'] = 'test-secret';
    process.env['APP_URL'] = 'http://localhost:3001';
  });
  afterEach(() => {
    delete process.env['DISCORD_CLIENT_ID'];
    delete process.env['DISCORD_CLIENT_SECRET'];
    delete process.env['APP_URL'];
  });

  it('returns a Discord OAuth authorize URL', () => {
    const url = buildDiscordInstallUrl('state-abc');
    expect(url).toContain('https://discord.com/api/oauth2/authorize');
    expect(url).toContain('state=state-abc');
    expect(url).toContain('client_id=test-client-id');
  });

  it('includes bot scope', () => {
    const url = buildDiscordInstallUrl('s');
    expect(url).toContain('scope=bot');
  });

  it('includes ADD_REACTIONS permission in bot permissions integer', () => {
    const url = buildDiscordInstallUrl('s');
    const params = new URLSearchParams(url.split('?')[1]);
    const perms = Number(params.get('permissions'));
    // ADD_REACTIONS = 0x40 = 64
    expect(perms & 64).toBe(64);
  });

  it('includes VIEW_CHANNEL permission', () => {
    const url = buildDiscordInstallUrl('s');
    const params = new URLSearchParams(url.split('?')[1]);
    const perms = Number(params.get('permissions'));
    // VIEW_CHANNEL = 0x400 = 1024
    expect(perms & 1024).toBe(1024);
  });

  it('includes Send Messages permission', () => {
    const url = buildDiscordInstallUrl('s');
    const params = new URLSearchParams(url.split('?')[1]);
    const perms = Number(params.get('permissions'));
    // Send Messages = 0x800 = 2048
    expect(perms & 2048).toBe(2048);
  });

  it('includes Read Message History permission', () => {
    const url = buildDiscordInstallUrl('s');
    const params = new URLSearchParams(url.split('?')[1]);
    const perms = Number(params.get('permissions'));
    // Read Message History = 0x10000 = 65536
    expect(perms & 65536).toBe(65536);
  });
});

// ─── exchangeDiscordCode ──────────────────────────────────────────────────────

describe('exchangeDiscordCode', () => {
  beforeEach(() => {
    process.env['DISCORD_CLIENT_ID'] = 'test-client-id';
    process.env['DISCORD_CLIENT_SECRET'] = 'test-secret';
    process.env['DISCORD_BOT_TOKEN'] = 'portal-bot-token';
    process.env['APP_URL'] = 'http://localhost:3001';
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete process.env['DISCORD_CLIENT_ID'];
    delete process.env['DISCORD_CLIENT_SECRET'];
    delete process.env['DISCORD_BOT_TOKEN'];
    delete process.env['APP_URL'];
    vi.restoreAllMocks();
  });

  it('creates a platform connection on success', async () => {
    const tokenPayload = {
      access_token: 'bot-tok',
      guild: { id: 'g1', name: 'Test Server' },
    };
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(tokenPayload), { status: 200 }))
      // Guild channel permission check
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));

    const result = await exchangeDiscordCode(mockDb, 'code-xyz', 'org-1');

    expect(result).toEqual({ connectionId: 'conn-discord-1' });
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        platform: 'discord',
        orgId: 'org-1',
      }),
    );
    fetchMock.mockRestore();
  });

  it('throws SERVER_LIMIT when Discord returns 100-server limit error', async () => {
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('Maximum number of guilds reached', { status: 400 }));

    await expect(exchangeDiscordCode(mockDb, 'code-xyz', 'org-1')).rejects.toThrow('SERVER_LIMIT');
    fetchMock.mockRestore();
  });

  it('throws MISSING_PERMISSIONS when guild channel list returns 403', async () => {
    const tokenPayload = {
      access_token: 'bot-tok',
      guild: { id: 'g1', name: 'Test Server' },
    };
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(tokenPayload), { status: 200 }))
      // Permission check returns 403 (bot lacks Manage Server)
      .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }));

    await expect(exchangeDiscordCode(mockDb, 'code-xyz', 'org-1')).rejects.toThrow('MISSING_PERMISSIONS');
    fetchMock.mockRestore();
  });

  it("stores the application's bot token, never the OAuth access token", async () => {
    const tokenPayload = { access_token: 'user-level-bearer', guild: { id: 'g1', name: 'Server' } };
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(tokenPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }));

    await exchangeDiscordCode(mockDb, 'code', 'org-1');

    const checkCall = fetchMock.mock.calls[1];
    expect((checkCall?.[1]?.headers as Record<string, string>)['Authorization']).toBe('Bot portal-bot-token');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ meta: expect.objectContaining({ token: 'enc:portal-bot-token' }) }),
    );
  });

  it('throws NOT_CONFIGURED when the server has no bot token', async () => {
    delete process.env['DISCORD_BOT_TOKEN'];
    const fetchMock = vi.spyOn(global, 'fetch');

    await expect(exchangeDiscordCode(mockDb, 'code', 'org-1')).rejects.toThrow('NOT_CONFIGURED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws BOT_TOKEN_REJECTED when Discord refuses the bot token or cannot find the server', async () => {
    for (const status of [401, 404]) {
      vi.spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response(JSON.stringify({ guild: { id: 'g1', name: 'S' } }), { status: 200 }))
        .mockResolvedValueOnce(new Response('nope', { status }));
      await expect(exchangeDiscordCode(mockDb, 'code', 'org-1')).rejects.toThrow('BOT_TOKEN_REJECTED');
      vi.restoreAllMocks();
    }
    expect(createPlatformConnection).not.toHaveBeenCalled();
  });

  it('throws NO_SERVER when Discord returns no server for the install', async () => {
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'x' }), { status: 200 }));

    await expect(exchangeDiscordCode(mockDb, 'code', 'org-1')).rejects.toThrow('NO_SERVER');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stores mode=bot in connection meta', async () => {
    const tokenPayload = { access_token: 'tok', guild: { id: 'g1', name: 'Server' } };
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(tokenPayload), { status: 200 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }));

    await exchangeDiscordCode(mockDb, 'code', 'org-1');

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ meta: expect.objectContaining({ mode: 'bot' }) }),
    );
    fetchMock.mockRestore();
  });
});

// ─── syncDiscordChannels ──────────────────────────────────────────────────────

describe('syncDiscordChannels', () => {
  afterEach(() => vi.restoreAllMocks());

  it('imports text and voice channels', async () => {
    const mockChannels = [
      { id: 'c1', name: 'general', type: 0 },
      { id: 'c2', name: 'voice', type: 2 },
      { id: 'c3', name: 'announcements', type: 0 },
    ];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(mockChannels), { status: 200 }));

    const result = await syncDiscordChannels(mockDb, 'conn-1', 'org-1', {
      guildId: 'guild-1',
      botToken: 'bot-token',
      audience: { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' },
    });

    expect(result.imported).toBe(3);
    expect(upsertChannel).toHaveBeenCalledTimes(3);
  });

  it('stores each channel with its kind, so the Channels page can name a forum or a stage', async () => {
    vi.mocked(upsertChannel).mockClear();
    const mockChannels = [
      { id: 'c1', name: 'general', type: 0 },
      { id: 'c2', name: 'ideas', type: 15 },
      { id: 'c3', name: 'town-hall', type: 13 },
    ];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(mockChannels), { status: 200 }));
    await syncDiscordChannels(mockDb, 'conn-1', 'org-1', {
      guildId: 'guild-1',
      botToken: 'bot-token',
      audience: { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' },
    });
    const kinds = vi.mocked(upsertChannel).mock.calls.map(([, data]) => [data.externalId, data.kind]);
    expect(kinds).toEqual([
      ['c1', 'text'],
      ['c2', 'forum'],
      ['c3', 'stage'],
    ]);
  });

  it('imports announcement, stage and forum channels and skips category and thread channels', async () => {
    const mockChannels = [
      { id: 'c1', name: 'general', type: 0 },
      { id: 'c2', name: 'news', type: 5 },
      { id: 'c3', name: 'Partners', type: 4 },
      { id: 'c4', name: 'town-hall', type: 13 },
      { id: 'c5', name: 'ideas', type: 15 },
      { id: 'c6', name: 'side-thread', type: 11 },
    ];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(mockChannels), { status: 200 }));

    const result = await syncDiscordChannels(mockDb, 'conn-1', 'org-1', {
      guildId: 'guild-1',
      botToken: 'bot-token',
      audience: { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' },
    });

    expect(result.imported).toBe(4);
    const ids = vi.mocked(upsertChannel).mock.calls.map((c) => c[1].externalId);
    expect(ids).toEqual(['c1', 'c2', 'c4', 'c5']);
  });

  it('returns imported=0 when the server has no channel that can take a post', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 'c1', name: 'Info', type: 4 }]), { status: 200 }),
    );

    const result = await syncDiscordChannels(mockDb, 'conn-1', 'org-1', {
      guildId: 'guild-1',
      botToken: 'bot-token',
      audience: { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' },
    });
    expect(result.imported).toBe(0);
  });

  it('throws on Discord API error', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(
      syncDiscordChannels(mockDb, 'conn-1', 'org-1', {
        guildId: 'guild-1',
        botToken: 'bad-token',
        audience: { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' },
      }),
    ).rejects.toThrow('Discord API error 401');
  });
});

// ─── connectDiscordWebhook ────────────────────────────────────────────────────

describe('connectDiscordWebhook', () => {
  afterEach(() => vi.restoreAllMocks());

  it('creates a webhook-mode connection', async () => {
    const webhookMeta = {
      id: 'wh-1',
      channel_id: 'ch-123',
      guild_id: 'guild-1',
      name: 'ChannelOps',
    };
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(webhookMeta), { status: 200 }));

    const result = await connectDiscordWebhook(mockDb, 'https://discord.com/api/webhooks/123/token', 'org-1', {
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
    });

    expect(result.connectionId).toBe('conn-discord-1');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ mode: 'webhook' }),
      }),
    );
  });

  it('rejects an invalid webhook URL', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Not found', { status: 404 }));

    await expect(
      connectDiscordWebhook(mockDb, 'https://discord.com/api/webhooks/bad/token', 'org-1', {
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
      }),
    ).rejects.toThrow('Invalid webhook URL');
  });

  it('encrypts the webhook URL in meta', async () => {
    const webhookMeta = { id: 'wh-2', channel_id: 'ch-2', guild_id: 'guild-2', name: 'hook' };
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(webhookMeta), { status: 200 }));

    const webhookUrl = 'https://discord.com/api/webhooks/456/secret-token';
    await connectDiscordWebhook(mockDb, webhookUrl, 'org-1', {
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ webhookUrl: `enc:${webhookUrl}` }),
      }),
    );
  });
});
