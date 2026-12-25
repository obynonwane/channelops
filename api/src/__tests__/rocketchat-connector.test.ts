/**
 * Unit tests for the Rocket.Chat connector service.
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
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-rc-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-rc-1' }),
}));

import { connectRocketchatServer } from '../services/rocketchat-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── connectRocketchatServer ──────────────────────────────────────────────────

describe('connectRocketchatServer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a platform connection on success', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '6.5.0' } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ channel: { name: 'general', _id: 'chan-1' } }), { status: 200 }),
      );

    const result = await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rocket.example.com',
      botToken: 'rc-token',
      userId: 'user-1',
      channelId: 'chan-1',
      channelName: 'general',
    });

    expect(result.connectionId).toBe('conn-rc-1');
    expect(result.channelId).toBe('chan-rc-1');
    expect(result.serverVersion).toBe('6.5.0');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ platform: 'rocketchat', orgId: 'org-1' }),
    );
    expect(upsertChannel).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ platform: 'rocketchat', externalId: 'chan-1' }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('uses channel name from channels.info API', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '7.0.0' } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ channel: { name: 'announcements', _id: 'c2' } }), { status: 200 }),
      );

    await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rc.example.com',
      botToken: 'tok',
      userId: 'uid',
      channelId: 'c2',
      channelName: 'fallback',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'announcements' }));
  });

  it('falls back to channelName when channel API fails', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '6.0.0' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rc.example.com',
      botToken: 'tok',
      userId: 'uid',
      channelId: 'c3',
      channelName: 'my-channel',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'my-channel' }));
  });

  it('throws when server info returns 401', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(
      connectRocketchatServer(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        serverUrl: 'https://rc.example.com',
        botToken: 'bad',
        userId: 'uid',
        channelId: 'c1',
        channelName: 'ch',
      }),
    ).rejects.toThrow('Could not connect to Rocket.Chat');
  });

  it('throws for Rocket.Chat version below 6.0.0', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ info: { version: '5.4.2' } }), { status: 200 }),
    );

    await expect(
      connectRocketchatServer(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        serverUrl: 'https://rc.example.com',
        botToken: 'tok',
        userId: 'uid',
        channelId: 'c1',
        channelName: 'ch',
      }),
    ).rejects.toThrow('not supported');
  });

  it('accepts Rocket.Chat version exactly 6.0.0', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '6.0.0' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ channel: { name: 'ch' } }), { status: 200 }));

    const result = await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rc.example.com',
      botToken: 'tok',
      userId: 'uid',
      channelId: 'c1',
      channelName: 'ch',
    });

    expect(result.serverVersion).toBe('6.0.0');
  });

  it('encrypts bot token in meta', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '6.5.0' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ channel: { name: 'ch' } }), { status: 200 }));

    await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rc.example.com',
      botToken: 'my-secret-token',
      userId: 'uid',
      channelId: 'c1',
      channelName: 'ch',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ token: 'enc:my-secret-token' }),
      }),
    );
  });

  it('stores userId in meta', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ info: { version: '6.5.0' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ channel: { name: 'ch' } }), { status: 200 }));

    await connectRocketchatServer(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      serverUrl: 'https://rc.example.com',
      botToken: 'tok',
      userId: 'user-bot-123',
      channelId: 'c1',
      channelName: 'ch',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ userId: 'user-bot-123' }),
      }),
    );
  });
});
