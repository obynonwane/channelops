import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const list = vi.fn();
const add = vi.fn();
const remove = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  suppression: {
    list: (...a: unknown[]) => list(...a),
    add: (...a: unknown[]) => add(...a),
    remove: (...a: unknown[]) => remove(...a),
  },
}));

import SuppressionPage from '../app/(app)/channels/suppression/page';

const item = (n: number) => ({
  id: `b${n}`,
  identifier: `person${n}@example.com`,
  platform: 'email',
  reason: 'manual',
  createdAt: '2026-12-01T10:00:00Z',
});

beforeEach(() => {
  list.mockReset();
  add.mockReset();
  remove.mockReset();
});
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

  it('drops a removed row at once, without reading the list again', async () => {
    list.mockResolvedValue({ items: [item(1), item(2)], nextCursor: null, total: 2 });
    remove.mockResolvedValue({});
    render(<SuppressionPage />);
    await screen.findByText('person1@example.com');
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]!);
    await waitFor(() => expect(screen.queryByText('person1@example.com')).toBeNull());
    expect(screen.getByText('Showing 1 of 1')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('says so when a removal fails, and keeps the row', async () => {
    list.mockResolvedValue({ items: [item(1)], nextCursor: null, total: 1 });
    remove.mockRejectedValue(new Error('network'));
    render(<SuppressionPage />);
    await screen.findByText('person1@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/Could not remove that entry/)).toBeTruthy();
    expect(screen.getByText('person1@example.com')).toBeTruthy();
  });

  it('shows only the error, not "No suppressed identifiers", when the first load fails', async () => {
    list.mockRejectedValue(new Error('network'));
    render(<SuppressionPage />);
    expect(await screen.findByText(/Could not load suppressed identifiers/)).toBeTruthy();
    expect(screen.queryByText('No suppressed identifiers.')).toBeNull();
  });
});
