/**
 * Unit tests for the Viber connector service and inbound webhook route.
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
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-viber-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
  deletePlatformConnection: vi.fn().mockResolvedValue(true),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-viber-1' }),
}));

vi.mock('../repositories/plan-limits.js', () => ({
  assertChannelLimit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../services/monitoring.js', () => ({
  ingestMessage: vi.fn().mockResolvedValue(undefined),
}));

import { connectViberBot } from '../services/viber-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── connectViberBot ──────────────────────────────────────────────────────────

describe('connectViberBot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env['APP_URL'];
  });

  it('creates a platform connection on success', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 0, name: 'My Viber Bot' }), { status: 200 }),
    );

    const result = await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'viber-token-123',
      botName: 'Fallback Name',
    });

    expect(result.connectionId).toBe('conn-viber-1');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        platform: 'viber',
        orgId: 'org-1',
      }),
    );
  });

  it('uses name from Viber API response as bot name', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 0, name: 'Official Bot' }), { status: 200 }),
    );

    await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'tok',
      botName: 'Fallback',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'Official Bot' }));
  });

  it('falls back to botName when API returns no name', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ status: 0 }), { status: 200 }));

    await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'tok',
      botName: 'My Bot',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(mockDb, expect.objectContaining({ name: 'My Bot' }));
  });

  it('throws when Viber API returns non-zero status', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 1, status_message: 'badToken' }), { status: 200 }),
    );

    await expect(connectViberBot(mockDb, { orgId: 'org-1', botToken: 'bad', botName: 'Bot' })).rejects.toThrow(
      'Invalid Viber bot token',
    );
  });

  it('encrypts the bot token in meta', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 0, name: 'Bot' }), { status: 200 }),
    );

    await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'secret-viber-token',
      botName: 'Bot',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ token: 'enc:secret-viber-token' }),
      }),
    );
  });

  it('registers webhook when APP_URL is set', async () => {
    process.env['APP_URL'] = 'https://app.channelops.io';
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 0, name: 'Bot' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 0 }), { status: 200 }));

    const result = await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'tok',
      botName: 'Bot',
    });

    expect(result.webhookRegistered).toBe(true);
    const secondCall = fetchSpy.mock.calls[1];
    expect(String(secondCall?.[0])).toContain('set_webhook');
  });

  it('webhookRegistered is false when APP_URL is not set', async () => {
    delete process.env['APP_URL'];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 0, name: 'Bot' }), { status: 200 }),
    );

    const result = await connectViberBot(mockDb, {
      orgId: 'org-1',
      botToken: 'tok',
      botName: 'Bot',
    });

    expect(result.webhookRegistered).toBe(false);
  });
});
