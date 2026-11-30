import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const listAnnouncements = vi.fn();
const listConversations = vi.fn();

vi.mock('../lib/api', () => ({
  announcements: { list: (...a: unknown[]) => listAnnouncements(...a) },
  conversations: { list: (...a: unknown[]) => listConversations(...a) },
}));

import NeedsYou from '../components/NeedsYou';

const ann = (id: string, title: string) => ({
  id,
  title,
  source: '',
  status: 'pending_approval',
  spaceId: 's1',
  createdAt: '2026-11-01T00:00:00Z',
  sendAt: null,
});
const conv = (id: string, subject: string) => ({
  id,
  orgId: 'o',
  channelId: 'c',
  channelName: 'Ops',
  platform: 'slack',
  partnerName: 'Acme',
  subject,
  type: 'question',
  status: 'open',
  priority: 'normal',
  assigneeId: null,
  messageCount: 1,
  lastMessageAt: '2026-11-01T00:00:00Z',
  createdAt: '2026-11-01T00:00:00Z',
  confidence: null,
});

describe('NeedsYou', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says so when nothing needs the operator', async () => {
    listAnnouncements.mockResolvedValue({ announcements: [] });
    listConversations.mockResolvedValue({ conversations: [] });
    render(<NeedsYou spaceId="s1" />);
    expect(await screen.findByText('Nothing needs you right now.')).toBeTruthy();
  });

  it('lists items as links to their pages', async () => {
    listAnnouncements.mockResolvedValue({ announcements: [ann('a1', 'Holiday hours')] });
    listConversations.mockResolvedValue({ conversations: [conv('c1', 'Where is my invoice?')] });
    render(<NeedsYou spaceId="s1" />);
    expect((await screen.findByText('Holiday hours')).closest('a')?.getAttribute('href')).toBe('/announcements/a1');
    expect(screen.getByText('Where is my invoice?').closest('a')?.getAttribute('href')).toBe('/conversations/c1');
  });

  it('shows five and a link for the rest', async () => {
    listAnnouncements.mockResolvedValue({
      announcements: Array.from({ length: 7 }, (_, i) => ann(`a${i}`, `Item ${i}`)),
    });
    listConversations.mockResolvedValue({ conversations: [] });
    render(<NeedsYou spaceId="s1" />);
    expect(await screen.findByText('See 2 more')).toBeTruthy();
    expect(screen.queryByText('Item 5')).toBeNull();
  });

  it('tells the operator when loading fails instead of showing an empty list', async () => {
    listAnnouncements.mockRejectedValue(new Error('boom'));
    listConversations.mockResolvedValue({ conversations: [] });
    render(<NeedsYou spaceId="s1" />);
    expect(await screen.findByText(/could not load this/)).toBeTruthy();
    expect(screen.queryByText('Nothing needs you right now.')).toBeNull();
  });
});
