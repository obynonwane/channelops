/** The Slack "Choose channels" list reads one page from Slack per request and searches by name across a few pages. */
import { describe, it, expect, vi, afterEach } from 'vitest';

const { mockConversationsList } = vi.hoisted(() => ({ mockConversationsList: vi.fn() }));

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['conversations'] = { list: mockConversationsList };
  }),
}));
vi.mock('../db/index.js', () => ({}));
vi.mock('../services/channel-home.js', () => ({ placeConnectionChannelsInHomeSpace: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({}));
vi.mock('../repositories/channels.js', () => ({}));

import { listSlackChannelsPage } from '../services/slack-connector.js';

const page = (names: string[], next = '') => ({
  channels: names.map((name) => ({ id: `C-${name}`, name, is_member: true, is_private: false })),
  response_metadata: { next_cursor: next },
});

afterEach(() => vi.clearAllMocks());

describe('listSlackChannelsPage', () => {
  it('asks Slack for exactly one page of the size wanted and passes the cursor through', async () => {
    mockConversationsList.mockResolvedValueOnce(page(['a', 'b'], 'next-1'));
    const result = await listSlackChannelsPage('tok', { limit: 50, cursor: 'start' });
    expect(mockConversationsList).toHaveBeenCalledTimes(1);
    expect(mockConversationsList).toHaveBeenCalledWith(expect.objectContaining({ limit: 50, cursor: 'start' }));
    expect(result).toMatchObject({ nextCursor: 'next-1' });
    expect(result.channels).toHaveLength(2);
  });

  it('searches by name, reading on until it has enough matches', async () => {
    mockConversationsList
      .mockResolvedValueOnce(page(['alpha', 'beta'], 'p2'))
      .mockResolvedValueOnce(page(['Gamma-ops', 'delta'], 'p3'))
      .mockResolvedValueOnce(page(['ops-two'], ''));
    const result = await listSlackChannelsPage('tok', { limit: 2, q: 'OPS' });
    expect(result.channels.map((c) => c.name)).toEqual(['Gamma-ops', 'ops-two']);
    expect(result.nextCursor).toBeNull();
  });

  it('stops after a few pages when nothing matches and says where to go on', async () => {
    mockConversationsList.mockResolvedValue(page(['x'], 'more'));
    const result = await listSlackChannelsPage('tok', { limit: 10, q: 'nothing' });
    expect(mockConversationsList).toHaveBeenCalledTimes(5);
    expect(result).toEqual({ channels: [], nextCursor: 'more' });
  });

  it('lets a Slack failure through, so the page can say it could not load', async () => {
    mockConversationsList.mockRejectedValueOnce(new Error('ratelimited'));
    await expect(listSlackChannelsPage('tok', { limit: 50 })).rejects.toThrow('ratelimited');
  });
});
