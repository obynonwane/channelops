import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const update = vi.fn();
vi.mock('../lib/api', () => ({ channels: { update: (...a: unknown[]) => update(...a) } }));

import { ChannelEnvControl } from '../components/ChannelEnvControl';

beforeEach(() => {
  vi.clearAllMocks();
  update.mockResolvedValue({ channel: {} });
});

describe('ChannelEnvControl', () => {
  it('makes a live channel a test channel', async () => {
    const onChanged = vi.fn();
    render(<ChannelEnvControl channelId="c1" env="live" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: /Live channel/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make this a test channel' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('c1', { env: 'test' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('makes a test channel live again', async () => {
    render(<ChannelEnvControl channelId="c1" env="test" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Test channel/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make this a live channel' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('c1', { env: 'live' }));
  });

  it('shows the refusal in plain words and leaves the menu open', async () => {
    update.mockRejectedValue(new Error('You do not have access to change this channel.'));
    const onChanged = vi.fn();
    render(<ChannelEnvControl channelId="c1" env="live" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: /Live channel/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make this a test channel' }));
    await screen.findByText('You do not have access to change this channel.');
    expect(onChanged).not.toHaveBeenCalled();
  });
});
