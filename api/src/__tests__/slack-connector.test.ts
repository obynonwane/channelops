/**
 * Unit tests for the Slack connector service.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// vi.hoisted runs before vi.mock factories so the variable is available in the factory closure.
const { mockConversationsList } = vi.hoisted(() => ({
  mockConversationsList: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['conversations'] = { list: mockConversationsList };
  }),
}));

vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

vi.mock('../db/index.js', () => ({}));
vi.mock('../services/channel-home.js', () => ({ placeConnectionChannelsInHomeSpace: vi.fn() }));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-slack-1' }),
  updatePlatformConnectionMeta: vi.fn(),
}));

vi.mock('../repositories/channels.js', () => ({
  ChannelChoiceError: class ChannelChoiceError extends Error {},
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-s-1' }),
}));

import { buildSlackInstallUrl, syncSlackChannels, listSlackChannelsPage } from '../services/slack-connector.js';
import { WebClient } from '@slack/web-api';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

describe('buildSlackInstallUrl', () => {
  beforeEach(() => {
    process.env['SLACK_CLIENT_ID'] = 'test-client-id';
    process.env['SLACK_CLIENT_SECRET'] = 'test-secret';
  });
  afterEach(() => {
    delete process.env['SLACK_CLIENT_ID'];
    delete process.env['SLACK_CLIENT_SECRET'];
  });

  it('returns Slack OAuth URL', () => {
    const url = buildSlackInstallUrl('state123');
    expect(url).toContain('https://slack.com/oauth/v2/authorize');
    expect(url).toContain('state=state123');
    expect(url).toContain('client_id=test-client-id');
  });

  it('includes required scopes', () => {
    const url = buildSlackInstallUrl('s');
    expect(url).toContain('channels%3Aread');
    expect(url).toContain('chat%3Awrite');
  });

  it('asks for the scopes the sender needs to attach files and to join a public channel', () => {
    const scope = new URL(buildSlackInstallUrl('s')).searchParams.get('scope');
    expect(scope?.split(',').sort()).toEqual(
      [
        'channels:join',
        'channels:read',
        'chat:write',
        'chat:write.customize',
        'chat:write.public',
        'files:write',
        'groups:read',
        'users:read',
      ].sort(),
    );
  });
});

describe('listSlackChannelsPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('returns channels', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'general', is_member: true, is_private: false },
        { id: 'C002', name: 'partners', is_member: false, is_private: false },
      ],
      response_metadata: { next_cursor: '' },
    });
    const { channels: channelList } = await listSlackChannelsPage('enc:token', { limit: 50 });
    expect(channelList).toHaveLength(2);
    expect(channelList[0]).toMatchObject({ id: 'C001', name: 'general' });
  });

  it('gives back Slack’s cursor and reads one page when nothing is searched for', async () => {
    mockConversationsList.mockResolvedValueOnce({
      channels: [{ id: 'C001', name: 'ch1', is_member: true, is_private: false }],
      response_metadata: { next_cursor: 'cursor2' },
    });
    const page = await listSlackChannelsPage('enc:token', { limit: 50 });
    expect(page.channels).toHaveLength(1);
    expect(page.nextCursor).toBe('cursor2');
    expect(mockConversationsList).toHaveBeenCalledTimes(1);
  });

  it('skips channels with missing id or name', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'good', is_member: true, is_private: false },
        { id: '', name: 'no-id', is_member: false, is_private: false },
        { id: 'C003', name: '', is_member: false, is_private: false },
      ],
      response_metadata: { next_cursor: '' },
    });
    const { channels: channelList } = await listSlackChannelsPage('enc:token', { limit: 50 });
    expect(channelList).toHaveLength(1);
    expect(channelList[0]!.id).toBe('C001');
  });
});

describe('syncSlackChannels', () => {
  afterEach(() => vi.clearAllMocks());

  it('imports all channels with no options', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'ch1', is_member: true },
        { id: 'C002', name: 'ch2', is_member: true },
        { id: 'C003', name: 'ch3', is_member: true },
      ],
      response_metadata: { next_cursor: '' },
    });
    const result = await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token');
    expect(result.imported).toBe(3);
    expect(result.skipped).toBe(0);
  });

  it('respects the limit option', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'ch1', is_member: true },
        { id: 'C002', name: 'ch2', is_member: true },
        { id: 'C003', name: 'ch3', is_member: true },
      ],
      response_metadata: { next_cursor: '' },
    });
    const result = await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token', { limit: 2 });
    expect(result.imported).toBe(2);
    expect(result.skipped).toBe(1);
  });

  it('filters to specific channelIds', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'ch1', is_member: true },
        { id: 'C002', name: 'ch2', is_member: true },
        { id: 'C003', name: 'ch3', is_member: true },
      ],
      response_metadata: { next_cursor: '' },
    });
    const result = await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token', {
      channelIds: ['C001', 'C003'],
    });
    expect(result.imported).toBe(2);
    expect(result.skipped).toBe(1);
  });

  it('names a channel whose Live or Test choice cannot be applied and imports the rest', async () => {
    const { upsertChannel, ChannelChoiceError } = await import('../repositories/channels.js');
    vi.mocked(upsertChannel)
      .mockResolvedValueOnce({ id: 'a' } as never)
      .mockRejectedValueOnce(
        new ChannelChoiceError('That channel is already added as live. Change it from the Channels page.'),
      )
      .mockResolvedValueOnce({ id: 'c' } as never);
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C001', name: 'ch1', is_member: true },
        { id: 'C002', name: 'ch2', is_member: true },
        { id: 'C003', name: 'ch3', is_member: true },
      ],
      response_metadata: { next_cursor: '' },
    });
    const result = await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token');
    expect(result.imported).toBe(2);
    expect(result.refused).toEqual([{ name: 'ch2', reason: expect.stringContaining('already added as live') }]);
  });

  it('still fails on an error that is not a choice problem', async () => {
    const { upsertChannel } = await import('../repositories/channels.js');
    vi.mocked(upsertChannel).mockRejectedValueOnce(new Error('database down'));
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C001', name: 'ch1', is_member: true }],
      response_metadata: { next_cursor: '' },
    });
    await expect(syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token')).rejects.toThrow('database down');
  });
});

describe('listSlackChannelsPage - is_ext_shared', () => {
  afterEach(() => vi.clearAllMocks());

  it('returns is_ext_shared: true for Slack Connect channels', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C010', name: 'acme-shared', is_member: true, is_private: false, is_ext_shared: true }],
      response_metadata: { next_cursor: '' },
    });
    const { channels: channelList } = await listSlackChannelsPage('tok', { limit: 50 });
    expect(channelList[0]).toMatchObject({ id: 'C010', is_ext_shared: true });
  });

  it('returns is_ext_shared: false for normal channels', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C011', name: 'general', is_member: true, is_private: false }],
      response_metadata: { next_cursor: '' },
    });
    const { channels: channelList } = await listSlackChannelsPage('tok', { limit: 50 });
    expect(channelList[0]).toMatchObject({ id: 'C011', is_ext_shared: false });
  });
});

describe('syncSlackChannels - auto-invite', () => {
  const mockJoin = vi.fn();

  beforeEach(() => {
    mockJoin.mockResolvedValue({});
    vi.mocked(WebClient).mockImplementation(function (this: WebClient) {
      (this as unknown as Record<string, unknown>)['conversations'] = { list: mockConversationsList, join: mockJoin };
    } as unknown as typeof WebClient);
  });

  afterEach(() => {
    vi.mocked(WebClient).mockImplementation(function (this: WebClient) {
      (this as unknown as Record<string, unknown>)['conversations'] = { list: mockConversationsList };
    } as unknown as typeof WebClient);
    vi.clearAllMocks();
  });

  it('calls conversations.join for non-private channels', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C020', name: 'announcements', is_member: false, is_private: false }],
      response_metadata: { next_cursor: '' },
    });
    await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token');
    expect(mockJoin).toHaveBeenCalledWith({ channel: 'C020' });
  });

  it('does not call conversations.join for private channels', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C021', name: 'private-team', is_member: false, is_private: true }],
      response_metadata: { next_cursor: '' },
    });
    await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token');
    expect(mockJoin).not.toHaveBeenCalled();
  });

  it('does not throw if conversations.join fails', async () => {
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C022', name: 'restricted', is_member: false, is_private: false }],
      response_metadata: { next_cursor: '' },
    });
    mockJoin.mockRejectedValue(new Error('channel_not_found'));
    await expect(syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token')).resolves.toMatchObject({ imported: 1 });
  });

  it('warns once when joining is refused for a missing permission, and still imports', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockConversationsList.mockResolvedValue({
      channels: [
        { id: 'C023', name: 'one', is_member: false, is_private: false },
        { id: 'C024', name: 'two', is_member: false, is_private: false },
      ],
      response_metadata: { next_cursor: '' },
    });
    mockJoin.mockRejectedValue(
      Object.assign(new Error('An API error occurred: missing_scope'), { data: { error: 'missing_scope' } }),
    );
    await expect(syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token')).resolves.toMatchObject({ imported: 2 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('channels:join');
    expect(mockJoin).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('conn-1');
    warn.mockRestore();
  });

  it('stays quiet when the bot is already in the channel', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockConversationsList.mockResolvedValue({
      channels: [{ id: 'C025', name: 'three', is_member: false, is_private: false }],
      response_metadata: { next_cursor: '' },
    });
    mockJoin.mockRejectedValue(
      Object.assign(new Error('already_in_channel'), { data: { error: 'already_in_channel' } }),
    );
    await syncSlackChannels(mockDb, 'conn-1', 'org-1', 'enc:token');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
