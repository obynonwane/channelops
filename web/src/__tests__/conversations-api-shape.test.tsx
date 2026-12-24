import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { name: 'Main' }, joinedSpaces: [] }),
}));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));

import ConversationsPage from '../app/(app)/conversations/page';
import { conversations } from '../lib/api';

const apiRow = {
  id: 'm1',
  channelId: 'ch1',
  channelName: 'ops-partners',
  channelPlatform: 'slack',
  senderId: 'U1',
  senderName: 'Grace Hopper',
  body: 'Our payout did not arrive this morning.\nCan you check?',
  classification: 'question',
  confidence: 92,
  status: 'pending',
  priority: 'normal',
  assigneeId: null,
  assigneeName: null,
  receivedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
  resolvedAt: null,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ conversations: [apiRow], nextCursor: null, total: 1, meta: {} }),
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('conversations page with a row the way the API sends it', () => {
  it('shows who wrote, what they said, the platform, the age and that it is open', async () => {
    render(<ConversationsPage />);
    expect(await screen.findByText('Grace Hopper')).toBeTruthy();
    expect(screen.getByText(/Our payout did not arrive this morning/)).toBeTruthy();
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Question', { selector: 'span' })).toBeTruthy();
    expect(screen.getByText('3h ago')).toBeTruthy();
    await waitFor(() => expect(screen.getByTitle('open')).toBeTruthy());
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('gives the conversation page the partner message as its thread', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ conversation: apiRow }) }),
    );
    const { conversation } = await conversations.get('m1');
    expect(conversation.messages).toEqual([
      expect.objectContaining({ id: 'm1', role: 'partner', senderName: 'Grace Hopper' }),
    ]);
  });
});
