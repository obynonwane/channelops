import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const list = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  suppression: { list: (...a: unknown[]) => list(...a), add: vi.fn(), remove: vi.fn() },
}));

import SuppressionPage from '../app/(app)/channels/suppression/page';

const item = (n: number) => ({
  id: `b${n}`,
  identifier: `person${n}@example.com`,
  platform: 'email',
  reason: 'manual',
  createdAt: '2026-12-01T10:00:00Z',
});

beforeEach(() => list.mockReset());
afterEach(cleanup);

describe('suppression list', () => {
  it('shows a page with a total, then adds the next page', async () => {
    list
      .mockResolvedValueOnce({ items: [item(1), item(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ items: [item(3)], nextCursor: null });
    render(<SuppressionPage />);
    expect(await screen.findByText('person2@example.com')).toBeTruthy();
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('person3@example.com')).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c' }));
  });

  it('asks the server for the search and the reason', async () => {
    list.mockResolvedValue({ items: [item(1)], nextCursor: null, total: 1 });
    render(<SuppressionPage />);
    await screen.findByText('person1@example.com');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search suppression list' }), { target: { value: 'bob' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'bounce' } });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'bob', reason: 'bounce', cursor: undefined })),
    );
  });

  it('says when nothing matches, and when the list is empty', async () => {
    list.mockResolvedValue({ items: [], nextCursor: null, total: 0 });
    render(<SuppressionPage />);
    expect(await screen.findByText('No suppressed identifiers.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'stop' } });
    expect(await screen.findByText('Nothing matches. Clear the search or the reason.')).toBeTruthy();
  });
});
