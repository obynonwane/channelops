/**
 * A group added through an invite that names a Space is assigned to that Space, and only when the Space belongs to
 * the organisation that made the invite. Repositories and Telegram are mocked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const { assignChannelToSpace, getSpace, channelHasSpaceAssignment } = vi.hoisted(() => ({
  assignChannelToSpace: vi.fn(),
  getSpace: vi.fn(),
  channelHasSpaceAssignment: vi.fn(),
}));

vi.mock('../db/index.js', () => ({ platformConnections: {}, channels: {}, orgs: {}, eq: vi.fn(), and: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
}));
vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-1', name: 'Group' }),
  assignChannelToSpace,
  channelHasSpaceAssignment,
}));
vi.mock('../repositories/spaces.js', () => ({ getSpace }));
vi.mock('../repositories/plan-limits.js', () => ({ assertChannelLimit: vi.fn().mockResolvedValue(undefined) }));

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

beforeEach(() => {
  vi.clearAllMocks();
  assignChannelToSpace.mockResolvedValue({});
  channelHasSpaceAssignment.mockResolvedValue(false);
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

describe('when the Space cannot be assigned', () => {
  it('still confirms to the group when the assignment fails', async () => {
    getSpace.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });
    assignChannelToSpace.mockRejectedValueOnce(new Error('database error'));
    const code = createInviteSession('org-1', 'space-1', null, 'user-1');
    const result = await handleStartCommand(mockDb, code, '-103', 'Group');
    expect(result?.channelId).toBe('chan-1');
    const sentMessages = mockFetch.mock.calls.filter(([url]) => String(url).endsWith('/sendMessage'));
    expect(sentMessages.length).toBe(1);
  });

  it('leaves a group that already has a Space where it is', async () => {
    channelHasSpaceAssignment.mockResolvedValueOnce(true);
    getSpace.mockResolvedValueOnce({ id: 'space-2', orgId: 'org-1' });
    const code = createInviteSession('org-1', 'space-2', null, 'user-1');
    await handleStartCommand(mockDb, code, '-104', 'Group');
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });

  it('assigns nothing when the invite has no recorded user', async () => {
    const code = createInviteSession('org-1', 'space-1', null, null);
    await handleStartCommand(mockDb, code, '-105', 'Group');
    expect(assignChannelToSpace).not.toHaveBeenCalled();
  });
});
