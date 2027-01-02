import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  channels: {},
  channelHealth: {},
  channelSpaceAssignments: {},
  platformConnections: {},
  decryptSecret: vi.fn((s: string) => s.replace(/^enc:/, '')),
}));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn().mockResolvedValue(undefined) }));

vi.mock('../lib/safe-fetch.js', () => ({ safeFetch: (url: string) => fetch(url) }));

import { processChannelHealth } from '../processors/channel-health.js';
import { createDb } from '../db/index.js';

const written: Array<Record<string, unknown>> = [];
const upsert = () => {
  const chain = {
    values: vi.fn((v: Record<string, unknown>) => {
      written.push(v);
      return chain;
    }),
    onConflictDoUpdate: vi.fn().mockResolvedValue([]),
  };
  return chain;
};

const mockDb = {
  insert: vi.fn(),
  update: vi.fn(),
  query: {
    channels: { findFirst: vi.fn(), findMany: vi.fn() },
    platformConnections: { findFirst: vi.fn() },
    channelHealth: { findFirst: vi.fn() },
    channelSpaceAssignments: { findMany: vi.fn() },
  },
};

const status = () => written.at(-1)?.['status'];

beforeEach(() => {
  vi.clearAllMocks();
  written.length = 0;
  vi.mocked(createDb).mockReturnValue(mockDb as unknown as ReturnType<typeof createDb>);
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/test');
  mockDb.insert.mockImplementation(upsert);
  mockDb.update.mockReturnValue({ set: () => ({ where: vi.fn().mockResolvedValue([]) }) });
  mockDb.query.channelSpaceAssignments.findMany.mockResolvedValue([]);
  mockDb.query.channels.findFirst.mockResolvedValue({
    id: 'ch-1',
    orgId: 'org-1',
    platform: 'whatsapp',
    name: 'general',
    env: 'live',
    externalId: '123',
    platformConnectionId: 'conn-1',
  });
  mockDb.query.platformConnections.findFirst.mockResolvedValue({ id: 'conn-1', meta: { token: 'enc:BOTTOKEN' } });
  mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'connected' });
});

describe('WhatsApp Cloud channel health', () => {
  beforeEach(() => {
    mockDb.query.channels.findFirst.mockResolvedValue({
      id: 'ch-1',
      orgId: 'org-1',
      platform: 'whatsapp',
      name: 'Partners',
      env: 'live',
      externalId: '2348000000000',
      platformConnectionId: 'conn-1',
    });
    mockDb.query.platformConnections.findFirst.mockResolvedValue({
      id: 'conn-1',
      meta: { token: 'enc:GRAPHTOKEN', phoneNumberId: '555' },
    });
  });

  it('asks Meta about the sending number with the decrypted token', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200 });
    await processChannelHealth({ channelId: 'ch-1' });
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/555?fields=id');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer GRAPHTOKEN');
    expect(status()).toBe('connected');
  });

  it('marks the channel disconnected and the connection revoked when Meta rejects the token', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 401 });
    await processChannelHealth({ channelId: 'ch-1' });
    expect(mockDb.update).toHaveBeenCalled();
    expect(status()).toBe('disconnected');
  });

  it('treats Meta error code 190 as a rejected token', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 190, message: 'Invalid OAuth access token.' } }),
    });
    await processChannelHealth({ channelId: 'ch-1' });
    expect(status()).toBe('disconnected');
  });

  it.each([429, 500, 503])('leaves a connected channel alone when Meta answers %i', async (code) => {
    mockFetch.mockResolvedValue({ ok: false, status: code, json: async () => ({}) });
    await processChannelHealth({ channelId: 'ch-1' });
    expect(written).toHaveLength(0);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('leaves the state alone when the request fails', async () => {
    mockFetch.mockRejectedValue(new Error('timeout'));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(written).toHaveLength(0);
  });
});
