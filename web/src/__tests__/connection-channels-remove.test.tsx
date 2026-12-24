import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RemoveControl } from '../components/ConnectionChannels';

const channel = { id: 'c1', name: 'general' };

describe('RemoveControl', () => {
  it('asks first, in plain words, and removes nothing until confirmed', () => {
    const onRemove = vi.fn();
    render(<RemoveControl channel={channel} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByText(/ChannelOps will stop sending to general and leave it/)).toBeTruthy();
    expect(screen.getByText(/Past messages stay in your history/)).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('removes the channel when confirmed and shows what happened', async () => {
    const onRemove = vi.fn().mockResolvedValue('Removed. ChannelOps left the channel.');
    render(<RemoveControl channel={channel} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(onRemove).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(screen.getByText('Removed. ChannelOps left the channel.')).toBeTruthy());
  });

  it('says so in plain words when it could not remove', async () => {
    render(<RemoveControl channel={channel} onRemove={vi.fn().mockRejectedValue(new Error('x'))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(screen.getByText('Could not remove this channel. Try again.')).toBeTruthy());
  });

  it('lets the owner close the row again after a failed removal', async () => {
    const onClose = vi.fn();
    render(
      <RemoveControl
        channel={channel}
        startAsking
        onClose={onClose}
        onRemove={vi.fn().mockRejectedValue(new Error('x'))}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(screen.getByText('Could not remove this channel. Try again.')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
