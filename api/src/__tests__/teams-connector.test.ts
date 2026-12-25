import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock DB ────────────────────────────────────────────────────────────────────

const mockDb = {
  query: {
    platformConnections: { findFirst: vi.fn() },
  },
  update: vi.fn(),
};

vi.mock('../database.js', () => ({ getDb: () => mockDb }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession: vi.fn() } }) }));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

vi.mock('../lib/oauth-state.js', () => ({
  generateOAuthState: (userId: string) => `state:${userId}`,
  verifyOAuthState: (state: string, userId: string) => state === `state:${userId}`,
}));

vi.mock('../db/index.js', () => ({
  users: { id: 'id' },
}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  deletePlatformConnection: vi.fn().mockResolvedValue(true),
}));
vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-1' }),
}));
vi.mock('../lib/oauth-temp-sessions.js', () => ({
  storeOAuthSession: vi.fn(),
  getOAuthSession: vi.fn(),
  deleteOAuthSession: vi.fn(),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { get: (k: string) => unknown }, next: () => Promise<void>) => {
    c.get = (k: string) => (k === 'orgId' ? 'org-1' : k === 'userId' ? 'user-1' : null);
    await next();
  }),
}));

import { addTeamsChannel } from '../services/teams-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';

describe('addTeamsChannel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects non-Teams webhook URLs', async () => {
    await expect(
      addTeamsChannel(mockDb as never, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        webhookUrl: 'https://hooks.slack.com/services/xxx',
        channelName: 'general',
      }),
    ).rejects.toThrow(/Teams incoming webhook/);
  });

  it('accepts webhook.office.com URLs', async () => {
    await addTeamsChannel(mockDb as never, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl: 'https://org.webhook.office.com/webhookb2/abc123/IncomingWebhook/def/ghi',
      channelName: 'Partner Ops',
    });
    expect(createPlatformConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ platform: 'teams', orgId: 'org-1', status: 'active' }),
    );
    expect(upsertChannel).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ platform: 'teams', name: 'Partner Ops' }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('accepts webhook.office365.com URLs', async () => {
    await expect(
      addTeamsChannel(mockDb as never, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        webhookUrl: 'https://org.webhook.office365.com/webhookb2/abc/IncomingWebhook/xyz',
        channelName: 'Test',
      }),
    ).resolves.toBeDefined();
  });

  it('encrypts the webhook URL before storing', async () => {
    const url = 'https://org.webhook.office.com/webhookb2/secret/IncomingWebhook/xyz';
    await addTeamsChannel(mockDb as never, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl: url,
      channelName: 'Ops',
    });
    expect(createPlatformConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        meta: expect.objectContaining({ token: `enc:${url}` }),
      }),
    );
  });
});
