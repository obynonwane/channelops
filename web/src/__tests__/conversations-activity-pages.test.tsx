import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const conversationList = vi.fn();
const auditList = vi.fn();
const members = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  conversations: { list: (...a: unknown[]) => conversationList(...a) },
  audit: { list: (...a: unknown[]) => auditList(...a) },
  spaces: { members: (...a: unknown[]) => members(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { name: 'Main' }, joinedSpaces: [] }),
}));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));

import ConversationsPage from '../app/(app)/conversations/page';
import ActivityPage from '../app/(app)/activity/page';

const conversation = (n: number) => ({
  id: `c${n}`,
  orgId: 'o',
  channelId: 'ch',
  channelName: 'general',
  platform: 'slack',
  partnerName: `Partner ${n}`,
  subject: `Subject ${n}`,
  type: 'question',
  status: 'open',
  priority: 'normal',
  assigneeId: null,
  messageCount: 1,
  lastMessageAt: '2026-12-01T10:00:00Z',
  createdAt: '2026-12-01T10:00:00Z',
  confidence: 90,
});

const entry = (n: number) => ({
  id: `e${n}`,
  action: 'announcement.sent',
  targetType: 'announcement',
  targetId: null,
  metadata: { title: `Entry ${n}` },
  createdAt: '2026-12-01T10:00:00Z',
  actorId: 'u1',
  spaceId: 'space-1',
  actorName: 'Ada',
  actorEmail: 'ada@example.com',
});

beforeEach(() => {
  conversationList.mockReset();
  auditList.mockReset();
  members.mockReset().mockResolvedValue({ members: [] });
});
afterEach(cleanup);

describe('conversations list', () => {
  it('shows a page with a total, then reaches the next page', async () => {
    conversationList
      .mockResolvedValueOnce({ conversations: [conversation(1), conversation(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ conversations: [conversation(3)], nextCursor: null });
    render(<ConversationsPage />);
    expect(await screen.findByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
    expect(conversationList).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c', spaceId: 'space-1' }));
  });

  it('asks the server for the status, the type and the held queue', async () => {
    conversationList.mockResolvedValue({ conversations: [conversation(1)], nextCursor: null, total: 1 });
    render(<ConversationsPage />);
    await screen.findByText('Showing 1 of 1');
    fireEvent.click(screen.getByRole('button', { name: 'Resolved' }));
    await waitFor(() =>
      expect(conversationList).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'resolved' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Incident' }));
    await waitFor(() =>
      expect(conversationList).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'resolved', type: 'incident' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Held for review' }));
    await waitFor(() => expect(conversationList).toHaveBeenLastCalledWith(expect.objectContaining({ held: '1' })));
  });
});

describe('activity feed', () => {
  it('shows the newest entries, then reaches older ones with Show more', async () => {
    auditList
      .mockResolvedValueOnce({ entries: [entry(1), entry(2)], nextCursor: 'c', limit: 50, offset: 0 })
      .mockResolvedValueOnce({ entries: [entry(3)], nextCursor: null, limit: 50, offset: 0 });
    render(<ActivityPage />);
    expect(await screen.findByRole('button', { name: 'Show more' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
    expect(auditList).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c', spaceId: 'space-1' }));
    expect(auditList).not.toHaveBeenCalledWith(expect.objectContaining({ limit: 200 }));
  });
});
