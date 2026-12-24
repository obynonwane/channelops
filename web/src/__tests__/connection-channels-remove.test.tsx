import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ConnectionChannels from '../components/ConnectionChannels';

const channels = [{ id: 'c1', name: 'general', env: 'live' }];

describe('ConnectionChannels remove', () => {
  it('shows no Remove button when nothing can be removed', () => {
    render(<ConnectionChannels channels={channels} emptyHint="none" />);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('asks first, in plain words, and removes nothing until confirmed', () => {
    const onRemove = vi.fn();
    render(<ConnectionChannels channels={channels} emptyHint="none" onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: /1 channel/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByText(/ChannelOps will stop sending to general and leave it/)).toBeTruthy();
    expect(screen.getByText(/Past messages stay in your history/)).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('removes the channel when confirmed and shows what happened', async () => {
    const onRemove = vi.fn().mockResolvedValue('Removed. ChannelOps left the channel.');
    render(<ConnectionChannels channels={channels} emptyHint="none" onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: /1 channel/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(onRemove).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(screen.getByText('Removed. ChannelOps left the channel.')).toBeTruthy());
  });
});
