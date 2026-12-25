import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const list = vi.fn();
const flags = vi.hoisted(() => ({ canRun: true }));

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  reminders: { list: (...a: unknown[]) => list(...a) },
}));
vi.mock('../lib/use-can-run-space', () => ({ useCanRunActiveSpace: () => flags.canRun }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 'space-1' }) }));

import RemindersPage from '../app/(app)/reminders/page';

const reminder = (n: number) => ({
  id: `r${n}`,
  spaceId: 'space-1',
  title: `Check ${n}`,
  message: 'm',
  status: 'active',
  intervalHours: 24,
  deadlineAt: null,
  maxSends: 5,
  createdAt: '2026-12-01T10:00:00Z',
});

beforeEach(() => list.mockReset());
afterEach(cleanup);

describe('reminders list', () => {
  it('offers New reminder only to someone who can run the Space', async () => {
    list.mockResolvedValue({ reminders: [reminder(1)], nextCursor: null, total: 1 });
    const { unmount } = render(<RemindersPage />);
    await screen.findByText('Check 1');
    expect(screen.getByRole('link', { name: 'New reminder' })).toBeTruthy();
    unmount();
    flags.canRun = false;
    try {
      render(<RemindersPage />);
      await screen.findByText('Check 1');
      expect(screen.queryByRole('link', { name: 'New reminder' })).toBeNull();
    } finally {
      flags.canRun = true;
    }
  });

  it('shows a page with a total, then adds the next page', async () => {
    list
      .mockResolvedValueOnce({ reminders: [reminder(1), reminder(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ reminders: [reminder(3)], nextCursor: null });
    render(<RemindersPage />);
    expect(await screen.findByText('Check 2')).toBeTruthy();
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Check 3')).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c', spaceId: 'space-1' }));
  });

  it('asks the server for the search and the status', async () => {
    list.mockResolvedValue({ reminders: [reminder(1)], nextCursor: null, total: 1 });
    render(<RemindersPage />);
    await screen.findByText('Check 1');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search reminders' }), { target: { value: 'weekly' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'paused' } });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'weekly', status: 'paused', cursor: undefined }),
      ),
    );
  });

  it('says when nothing matches, and when there are no reminders yet', async () => {
    list.mockResolvedValue({ reminders: [], nextCursor: null, total: 0 });
    render(<RemindersPage />);
    expect(await screen.findByText('No reminders yet.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'ended' } });
    expect(await screen.findByText('No reminders match. Clear the search or the status.')).toBeTruthy();
  });
});
