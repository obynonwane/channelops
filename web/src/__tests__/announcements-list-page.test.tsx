import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const list = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  announcements: { list: (...a: unknown[]) => list(...a) },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 'space-1' }) }));
vi.mock('../lib/use-can-run-space', () => ({ useCanRunActiveSpace: () => true }));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));

import AnnouncementsPage from '../app/(app)/announcements/page';

const row = (n: number, status = 'sent') => ({
  id: `a${n}`,
  title: `Update ${n}`,
  source: '',
  status,
  spaceId: 'space-1',
  createdAt: '2026-12-01T10:00:00Z',
  sendAt: null,
  deliveredCount: 1,
  targetedCount: 1,
  confirmedCount: 0,
});

beforeEach(() => list.mockReset());
afterEach(cleanup);

describe('announcements list', () => {
  it('shows the first page with a total, then adds the next page', async () => {
    list
      .mockResolvedValueOnce({ announcements: [row(1), row(2)], nextCursor: 'c1', total: 3 })
      .mockResolvedValueOnce({ announcements: [row(3)], nextCursor: null });
    render(<AnnouncementsPage />);
    expect(await screen.findByText('Update 2')).toBeTruthy();
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Update 3')).toBeTruthy();
    expect(screen.getByText('Showing 3 of 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ spaceId: 'space-1', cursor: 'c1' }));
  });

  it('asks the server for a status and for a search, starting again from the first page', async () => {
    list.mockResolvedValue({ announcements: [row(1, 'draft')], nextCursor: null, total: 1 });
    render(<AnnouncementsPage />);
    await screen.findByText('Update 1');
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'draft' } });
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'draft' })));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search announcements' }), { target: { value: 'roadmap' } });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'draft', q: 'roadmap', cursor: undefined }),
      ),
    );
  });

  it('says when nothing matches the filters, and when there is nothing yet', async () => {
    list.mockResolvedValue({ announcements: [], nextCursor: null, total: 0 });
    render(<AnnouncementsPage />);
    expect(await screen.findByText('No announcements yet.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'failed' } });
    expect(await screen.findByText('No announcements match. Clear the search or the status.')).toBeTruthy();
  });

  it('shows a plain failure message with Try again', async () => {
    list
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ announcements: [row(1)], nextCursor: null, total: 1 });
    render(<AnnouncementsPage />);
    expect(await screen.findByText(/Could not load announcements\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Update 1')).toBeTruthy();
  });
});
