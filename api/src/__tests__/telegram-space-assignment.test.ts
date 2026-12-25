/**
 * A group added through an invite is placed in the invite's Space, and only when that Space still belongs to the
 * organisation that made the invite. Repositories and Telegram are mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { upsertChannel, getSpace } = vi.hoisted(() => ({ upsertChannel: vi.fn(), getSpace: vi.fn() }));

vi.mock('../db/index.js', () => ({ platformConnections: {}, channels: {}, orgs: {}, eq: vi.fn(), and: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
}));
vi.mock('../repositories/channels.js', () => ({ ChannelChoiceError: class extends Error {}, upsertChannel }));
vi.mock('../repositories/spaces.js', () => ({ getSpace }));

import { createInviteSession, handleStartCommand } from '../services/telegram-connector.js';
import type { Db } from '../db/index.js';

const mockDb = {
  query: {
    platformConnections: { findFirst: vi.fn().mockResolvedValue(null) },
    channels: { findFirst: vi.fn().mockResolvedValue(null) },
  },
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockResolvedValue([]),
} as unknown as Db;

const sentMessages = () => mockFetch.mock.calls.filter(([url]) => String(url).endsWith('/sendMessage'));

beforeEach(() => {
  vi.clearAllMocks();
  upsertChannel.mockResolvedValue({ id: 'chan-1', name: 'Group' });
  getSpace.mockResolvedValue({ id: 'space-1', orgId: 'org-1' });
  process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
  mockFetch.mockResolvedValue({ json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'TestBot' } }) });
});

describe('/start with an invite that names a Space', () => {
  it('places the group in that Space, by the person who made the invite', async () => {
    const code = createInviteSession('org-1', 'space-1', null, 'user-1', ['aud-1']);
    const result = await handleStartCommand(mockDb, code, '-100', 'Group');
    expect(result?.channelId).toBe('chan-1');
    expect(getSpace).toHaveBeenCalledWith(expect.anything(), 'space-1', 'org-1');
    expect(upsertChannel).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orgId: 'org-1', externalId: '-100' }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('adds nothing and asks for a new invite when the Space is no longer the organisation’s', async () => {
    getSpace.mockResolvedValueOnce(undefined);
    const code = createInviteSession('org-1', 'space-of-another-org', null, 'user-1', ['aud-1']);
    const result = await handleStartCommand(mockDb, code, '-101', 'Group');
    expect(result).toBeNull();
    expect(upsertChannel).not.toHaveBeenCalled();
    expect(sentMessages()).toHaveLength(1);
  });

  it('checks no Space when the invite names none', async () => {
    const code = createInviteSession('org-1', null, null, 'user-1', ['aud-1']);
    await handleStartCommand(mockDb, code, '-102', 'Group');
    expect(getSpace).not.toHaveBeenCalled();
    expect(upsertChannel).toHaveBeenCalledWith(expect.anything(), expect.anything(), { audienceIds: ['aud-1'] });
  });

  it('places nothing when the invite has no recorded user', async () => {
    const code = createInviteSession('org-1', 'space-1', null, null, ['aud-1']);
    await handleStartCommand(mockDb, code, '-105', 'Group');
    expect(upsertChannel).toHaveBeenCalledWith(expect.anything(), expect.anything(), { audienceIds: ['aud-1'] });
  });
});
