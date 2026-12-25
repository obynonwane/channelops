/**
 * Unit tests for the Mattermost connector service.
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
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-mm-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-mm-1' }),
}));

import { connectMattermostServer } from '../services/mattermost-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── connectMattermostServer ──────────────────────────────────────────────────

describe('connectMattermostServer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a platform connection on success', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '9.0.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'General', id: 'chan-id' }), { status: 200 }));

    const result = await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mattermost.example.com',
      botToken: 'mm-token',
      channelId: 'chan-id',
      channelName: 'general',
    });

    expect(result.connectionId).toBe('conn-mm-1');
    expect(result.channelId).toBe('chan-mm-1');
    expect(result.serverVersion).toBe('9.0.0');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ platform: 'mattermost', orgId: 'org-1' }),
    );
    expect(upsertChannel).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ platform: 'mattermost', externalId: 'chan-id' }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('uses display_name from channel API if available', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '8.1.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'Town Square' }), { status: 200 }));

    await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mm.example.com',
      botToken: 'tok',
      channelId: 'c1',
      channelName: 'fallback',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'Town Square' }));
  });

  it('falls back to channelName when channel API fails', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '9.5.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }));

    await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mm.example.com',
      botToken: 'tok',
      channelId: 'c1',
      channelName: 'my-channel',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'my-channel' }));
  });

  it('throws on invalid bot token or unreachable server', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(
      connectMattermostServer(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        serverUrl: 'https://mm.example.com',
        botToken: 'bad-token',
        channelId: 'c1',
        channelName: 'general',
      }),
    ).rejects.toThrow('Could not connect to Mattermost');
  });

  it('throws for Mattermost version below 7.0.0', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ Version: '6.9.0' }), { status: 200 }),
    );

    await expect(
      connectMattermostServer(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        serverUrl: 'https://mm.example.com',
        botToken: 'tok',
        channelId: 'c1',
        channelName: 'general',
      }),
    ).rejects.toThrow('not supported');
  });

  it('accepts Mattermost version exactly 7.0.0', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '7.0.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'Ch' }), { status: 200 }));

    const result = await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mm.example.com',
      botToken: 'tok',
      channelId: 'c1',
      channelName: 'general',
    });

    expect(result.serverVersion).toBe('7.0.0');
  });

  it('encrypts bot token in meta', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '9.0.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'Ch' }), { status: 200 }));

    await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mm.example.com',
      botToken: 'super-secret',
      channelId: 'c1',
      channelName: 'general',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ token: 'enc:super-secret' }),
      }),
    );
  });

  it('strips trailing slash from serverUrl before storing', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ Version: '9.0.0' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'Ch' }), { status: 200 }));

    await connectMattermostServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://mm.example.com/',
      botToken: 'tok',
      channelId: 'c1',
      channelName: 'Ch',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ serverUrl: 'https://mm.example.com' }),
      }),
    );
  });
});
