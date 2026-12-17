import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getConnection, disconnect, listViber } = vi.hoisted(() => ({
  getConnection: vi.fn(),
  disconnect: vi.fn(),
  listViber: vi.fn(),
}));
vi.mock('../repositories/platform-connections.js', async (orig) => ({
  ...(await orig<typeof import('../repositories/platform-connections.js')>()),
  getPlatformConnection: getConnection,
  listConnectionsForPlatformAcrossOrgs: listViber,
}));
vi.mock('../services/connection-disconnect.js', () => ({ disconnectConnection: disconnect }));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => s,
  decryptSecret: (s: string) => {
    if (s === 'garbage') throw new Error('bad ciphertext');
    return `decrypted:${s}`;
  },
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { disconnectViberConnection } from '../services/viber-connector.js';

const db = {} as never;
const order: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  getConnection.mockResolvedValue({ id: 'c1', platform: 'viber', meta: { token: 'enc-token' } });
  listViber.mockResolvedValue([{ id: 'c1', status: 'active', meta: { token: 'enc-token' } }]);
  disconnect.mockImplementation(async () => {
    order.push('disconnect');
    return 'disconnected';
  });
  mockFetch.mockImplementation(async () => {
    order.push('unregister');
    return { ok: true, json: async () => ({ status: 0 }) };
  });
});

describe('disconnectViberConnection', () => {
  it('removes the webhook at Viber before the credentials are wiped', async () => {
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: true });
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://chatapi.viber.com/pa/set_webhook');
    expect((init.headers as Record<string, string>)['X-Viber-Auth-Token']).toBe('decrypted:enc-token');
    expect(JSON.parse(String(init.body))).toEqual({ url: '' });
    expect(order).toEqual(['unregister', 'disconnect']);
  });

  it('still disconnects, and says the webhook may remain, when Viber refuses', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ status: 2, status_message: 'invalidAuthToken' }) });
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: false });
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('still disconnects when Viber cannot be reached', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: false });
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('still disconnects, without calling Viber, when the stored token cannot be read', async () => {
    getConnection.mockResolvedValue({ id: 'c1', platform: 'viber', meta: { token: 'garbage' } });
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: null });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('keeps the webhook while another live connection uses the same bot', async () => {
    listViber.mockResolvedValue([
      { id: 'c1', status: 'active', meta: { token: 'enc-token' } },
      { id: 'c2', status: 'active', meta: { token: 'enc-token' } },
    ]);
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: null, keptForOthers: true });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('removes the webhook when the other connection on that bot is already disconnected, or is another bot', async () => {
    listViber.mockResolvedValue([
      { id: 'c1', status: 'active', meta: { token: 'enc-token' } },
      { id: 'c2', status: 'disconnected', meta: { token: 'enc-token' } },
      { id: 'c3', status: 'active', meta: { token: 'other-token' } },
    ]);
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toEqual({ webhookRemoved: true });
  });

  it('answers not found, and changes nothing, for another platform or another organisation', async () => {
    getConnection.mockResolvedValue(undefined);
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toBe('not_found');
    getConnection.mockResolvedValue({ id: 'c1', platform: 'line', meta: { token: 'x' } });
    expect(await disconnectViberConnection(db, 'org-1', 'c1')).toBe('not_found');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });
});
