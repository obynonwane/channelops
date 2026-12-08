import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getConnection, disconnect } = vi.hoisted(() => ({ getConnection: vi.fn(), disconnect: vi.fn() }));
vi.mock('../repositories/platform-connections.js', async (orig) => ({
  ...(await orig<typeof import('../repositories/platform-connections.js')>()),
  getPlatformConnection: getConnection,
}));
vi.mock('../services/connection-disconnect.js', () => ({ disconnectConnection: disconnect }));
vi.mock('../lib/secrets.js', () => ({
  decryptSecret: (s: string) => {
    if (s === 'garbage') throw new Error('bad ciphertext');
    return `decrypted:${s}`;
  },
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { disconnectSlackConnection } from '../services/slack-connector.js';

const db = {} as never;

beforeEach(() => {
  vi.clearAllMocks();
  getConnection.mockResolvedValue({ id: 'c1', meta: { token: 'enc-token' } });
  disconnect.mockResolvedValue('disconnected');
});

describe('disconnectSlackConnection', () => {
  it('revokes the token at Slack, then disconnects, and says the access was removed', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, revoked: true }) });
    const result = await disconnectSlackConnection(db, 'org-1', 'c1');
    expect(result).toEqual({ tokenRevoked: true });
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://slack.com/api/auth.revoke');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer decrypted:enc-token');
    expect(disconnect).toHaveBeenCalledWith(db, 'org-1', 'slack', 'c1');
  });

  it('still disconnects when Slack refuses, and says the access was not confirmed removed', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: false, error: 'invalid_auth' }) });
    await expect(disconnectSlackConnection(db, 'org-1', 'c1')).resolves.toEqual({ tokenRevoked: false });
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('still disconnects when Slack cannot be reached', async () => {
    mockFetch.mockRejectedValueOnce(new Error('network timeout'));
    await expect(disconnectSlackConnection(db, 'org-1', 'c1')).resolves.toEqual({ tokenRevoked: false });
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('still disconnects when the stored token cannot be read', async () => {
    getConnection.mockResolvedValue({ id: 'c1', meta: { token: 'garbage' } });
    const result = await disconnectSlackConnection(db, 'org-1', 'c1');
    expect(result).toEqual({ tokenRevoked: false });
    expect(disconnect).toHaveBeenCalledOnce();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('has no live access to remove when the connection has no token', async () => {
    getConnection.mockResolvedValue({ id: 'c1', meta: {} });
    await expect(disconnectSlackConnection(db, 'org-1', 'c1')).resolves.toEqual({ tokenRevoked: true });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('says not found, and revokes nothing, for a connection that is not this organisation’s', async () => {
    getConnection.mockResolvedValue(undefined);
    await expect(disconnectSlackConnection(db, 'org-1', 'c9')).resolves.toBe('not_found');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('never writes the token to the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockRejectedValueOnce(new Error('network timeout'));
    await disconnectSlackConnection(db, 'org-1', 'c1');
    const logged = JSON.stringify([...log.mock.calls, ...warn.mock.calls]);
    expect(logged).not.toContain('enc-token');
    expect(logged).not.toContain('decrypted:');
  });
});
