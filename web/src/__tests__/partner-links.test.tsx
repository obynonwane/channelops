import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const get = vi.fn();
const update = vi.fn();
const tags = vi.fn();
const linkableChannels = vi.fn();
const channelUpdate = vi.fn();
vi.mock('../lib/api', () => ({
  partners: {
    get: (...a: unknown[]) => get(...a),
    update: (...a: unknown[]) => update(...a),
    tags: (...a: unknown[]) => tags(...a),
    linkableChannels: (...a: unknown[]) => linkableChannels(...a),
  },
  channels: { update: (...a: unknown[]) => channelUpdate(...a) },
}));

import { PartnerLinks } from '../components/PartnerLinks';
import type { PartnerDetail } from '../lib/api';

const partner = {
  id: 'p1',
  spaceId: 's1',
  name: 'Acme',
  tags: ['west'],
  channels: [{ id: 'c1', name: 'General', platform: 'slack', env: 'live' }],
} as unknown as PartnerDetail;

beforeEach(() => {
  vi.clearAllMocks();
  tags.mockResolvedValue({ tags: [{ tag: 'validators', count: 2 }] });
  linkableChannels.mockResolvedValue({ channels: [], nextCursor: null });
  update.mockResolvedValue({ partner: {} });
  channelUpdate.mockResolvedValue({ channel: {} });
  get.mockResolvedValue({ partner: { ...partner, channels: [] } });
});

describe('PartnerLinks', () => {
  it("offers the partner's own Space's tags and saves a changed list", async () => {
    const onPartner = vi.fn();
    render(<PartnerLinks canRun partner={partner} onPartner={onPartner} />);
    await waitFor(() => expect(tags).toHaveBeenCalledWith('s1'));
    fireEvent.click(await screen.findByRole('button', { name: 'validators' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('p1', { tags: ['west', 'validators'] }));
    await waitFor(() => expect(onPartner).toHaveBeenCalled());
  });

  it('shows a refusal when saving tags fails, and Cancel puts the saved tags back', async () => {
    update.mockRejectedValue(new Error('Could not save.'));
    render(<PartnerLinks canRun partner={partner} onPartner={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'validators' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
    await screen.findByText('Could not save.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Save tags' })).toBeNull();
  });

  it('unlinks a channel and reloads the partner', async () => {
    const onPartner = vi.fn();
    render(<PartnerLinks canRun partner={partner} onPartner={onPartner} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    await waitFor(() => expect(channelUpdate).toHaveBeenCalledWith('c1', { partnerId: null }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(onPartner).toHaveBeenCalled());
  });

  it('says so in plain words when unlinking is refused', async () => {
    channelUpdate.mockRejectedValue(new Error('You do not have access to change this channel.'));
    render(<PartnerLinks canRun partner={partner} onPartner={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    await screen.findByText('You do not have access to change this channel.');
  });
});
