/**
 * A group added through an invite that names a Space is assigned to that Space, and only when the Space belongs to
 * the organisation that made the invite. Repositories and Telegram are mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { assignChannelToSpace, getSpace } = vi.hoisted(() => ({
  assignChannelToSpace: vi.fn(),
  getSpace: vi.fn(),
}));

vi.mock('../db/index.js', () => ({ platformConnections: {}, channels: {}, orgs: {}, eq: vi.fn(), and: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
}));
vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-1', name: 'Group' }),
  assignChannelToSpace,
}));
vi.mock('../repositories/spaces.js', () => ({ getSpace }));
vi.mock('../repositories/plan-limits.js', () => ({ assertChannelLimit: vi.fn().mockResolvedValue(undefined) }));

import { createInviteSession, handleStartCommand, handleMyChatMember } from '../services/telegram-connector.js';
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

beforeEach(() => {
  vi.clearAllMocks();
  assignChannelToSpace.mockResolvedValue({});
  process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
  mockFetch.mockResolvedValue({ json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'TestBot' } }) });
});

describe('/start with an invite that names a Space', () => {
  it("assigns the group to that Space when it is the organisation's", async () => {
    getSpace.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });
    const code = createInviteSession('org-1', 'space-1', null, 'user-1');
    await handleStartCommand(mockDb, code, '-100', 'Group');
    expect(getSpace).toHaveBeenCalledWith(expect.anything(), 'space-1', 'org-1');
    expect(assignChannelToSpace).toHaveBeenCalledWith(expect.anything(), 'chan-1', 'space-1', 'user-1');
  });

  it('still registers the group but assigns nothing when the Space is not the organisation’s', async () => {
    getSpace.mockResolvedValueOnce(undefined);
    const code = createInviteSession('org-1', 'space-of-another-org', null, 'user-1');
    const result = await handleStartCommand(mockDb, code, '-101', 'Group');
    expect(result?.channelId).toBe('chan-1');
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });

  it('assigns nothing when the invite names no Space', async () => {
    const code = createInviteSession('org-1', null, null, 'user-1');
    await handleStartCommand(mockDb, code, '-102', 'Group');
    expect(getSpace).not.toHaveBeenCalled();
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });
});

describe('bot added to a group with a pending invite that names a Space', () => {
  it('assigns the group to that Space', async () => {
    getSpace.mockResolvedValueOnce({ id: 'space-2', orgId: 'org-9' });
    createInviteSession('org-9', 'space-2', null, 'user-9');
    await handleMyChatMember(mockDb, 'administrator', '-200', 'Added group');
    expect(assignChannelToSpace).toHaveBeenCalledWith(expect.anything(), 'chan-1', 'space-2', 'user-9');
  });
});
