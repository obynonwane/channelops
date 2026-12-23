import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const linkableChannels = vi.fn();
const update = vi.fn();
vi.mock('../lib/api', () => ({
  partners: { linkableChannels: (...a: unknown[]) => linkableChannels(...a) },
  channels: { update: (...a: unknown[]) => update(...a) },
}));

import { LinkChannel } from '../components/LinkChannel';
import PartnerChannels from '../components/PartnerChannels';

beforeEach(() => {
  vi.clearAllMocks();
  linkableChannels.mockResolvedValue({
    channels: [{ id: 'c1', name: 'Acme announcements', platform: 'slack' }],
    nextCursor: null,
  });
  update.mockResolvedValue({ channel: {} });
});

describe('LinkChannel', () => {
  it('lists the channels left to link and links the one picked', async () => {
    const onChanged = vi.fn();
    render(<LinkChannel partnerId="p1" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Link a channel' }));
    await screen.findByText('Acme announcements');
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('c1', { partnerId: 'p1' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('says so when no channel is left', async () => {
    linkableChannels.mockResolvedValue({ channels: [], nextCursor: null });
    render(<LinkChannel partnerId="p1" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Link a channel' }));
    await screen.findByText(/No channels left to link in this Space/);
  });

  it('shows the refusal in plain words when linking fails', async () => {
    update.mockRejectedValue(new Error('You do not have access to change this channel.'));
    render(<LinkChannel partnerId="p1" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Link a channel' }));
    await screen.findByText('Acme announcements');
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    await screen.findByText('You do not have access to change this channel.');
  });
});

describe('PartnerChannels unlink', () => {
  it('offers Unlink only when it can be used', () => {
    const channels = [{ id: 'c1', name: 'General', platform: 'slack', env: 'live' }];
    const { rerender } = render(<PartnerChannels channels={channels} />);
    expect(screen.queryByRole('button', { name: 'Unlink' })).toBeNull();
    const onUnlink = vi.fn();
    rerender(<PartnerChannels channels={channels} onUnlink={onUnlink} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(onUnlink).toHaveBeenCalledWith('c1');
  });
});
