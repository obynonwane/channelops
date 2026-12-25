/**
 * Unit tests for the LINE connector service and inbound webhook route.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── Mock db/index helpers ────────────────────────────────────────────────────
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

vi.mock('../lib/oauth-state.js', () => ({
  generateOAuthState: vi.fn(() => 'mock-state'),
  verifyOAuthState: vi.fn(() => true),
}));

vi.mock('../db/index.js', () => ({
  platformConnections: {},
  eq: vi.fn(),
}));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-line-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
  deletePlatformConnection: vi.fn().mockResolvedValue(true),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-line-1' }),
}));

vi.mock('../services/monitoring.js', () => ({
  ingestMessage: vi.fn().mockResolvedValue(undefined),
}));

import { connectLineChannel } from '../services/line-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── connectLineChannel ───────────────────────────────────────────────────────

describe('connectLineChannel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env['APP_URL'];
  });

  it('creates a platform connection on success', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ displayName: 'My Bot', basicId: '@mybot' }), { status: 200 }),
    );

    const result = await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'access-token-123',
      channelName: 'My Channel',
      chatId: 'chat-id-1',
    });

    expect(result.connectionId).toBe('conn-line-1');
    expect(result.channelId).toBe('chan-line-1');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        platform: 'line',
        orgId: 'org-1',
      }),
    );
    expect(upsertChannel).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        platform: 'line',
        externalId: 'chat-id-1',
      }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('uses displayName from LINE API as bot name', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ displayName: 'Cool Bot' }), { status: 200 }),
    );

    await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'token',
      channelName: 'Fallback Name',
      chatId: 'chat-1',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'Cool Bot' }));
  });

  it('falls back to channelName when API returns no displayName', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'token',
      channelName: 'Fallback Channel',
      chatId: 'chat-2',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ name: 'Fallback Channel' }),
    );
  });

  it('throws Invalid LINE channel access token on 401', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(
      connectLineChannel(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        channelAccessToken: 'bad-token',
        channelName: 'My Channel',
        chatId: 'chat-1',
      }),
    ).rejects.toThrow('Invalid LINE channel access token');
  });

  it('encrypts the access token in meta', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ displayName: 'Bot' }), { status: 200 }),
    );

    await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'my-secret-token',
      channelName: 'Ch',
      chatId: 'c1',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ token: 'enc:my-secret-token' }),
      }),
    );
  });

  it('registers webhook when APP_URL is set', async () => {
    process.env['APP_URL'] = 'https://app.channelops.io';
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ displayName: 'Bot' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const result = await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'tok',
      channelName: 'Ch',
      chatId: 'c1',
    });

    expect(result.webhookRegistered).toBe(true);
    const secondCall = fetchSpy.mock.calls[1];
    expect(secondCall?.[0]).toContain('webhook/endpoint');
  });

  it('webhookRegistered is false when APP_URL is not set', async () => {
    delete process.env['APP_URL'];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ displayName: 'Bot' }), { status: 200 }),
    );

    const result = await connectLineChannel(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      channelAccessToken: 'tok',
      channelName: 'Ch',
      chatId: 'c1',
    });

    expect(result.webhookRegistered).toBe(false);
  });
});
