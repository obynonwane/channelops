import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const channels = vi.fn();
vi.mock('../components/AddingToSpace', () => ({ default: () => null }));
vi.mock('../lib/api', () => ({
  audiences: { list: vi.fn().mockResolvedValue({ audiences: [] }) },
  connectors: { discord: { channels: (...a: unknown[]) => channels(...a) } },
}));

import DiscordSyncModal from '../components/DiscordSyncModal';

const LIST = [
  { id: 't1', name: 'general', kind: 'text', connected: true, leftOut: false, botCanPost: true },
  { id: 'v1', name: 'lounge', kind: 'voice', connected: false, leftOut: false, botCanPost: true },
  { id: 'f1', name: 'ideas', kind: 'forum', connected: false, leftOut: false, botCanPost: true },
  { id: 'p1', name: 'staff', kind: 'text', connected: false, leftOut: false, botCanPost: false },
  { id: 'a1', name: 'news', kind: 'announcement', connected: false, leftOut: true, botCanPost: true },
];

async function open(onSync = vi.fn(), onClose = vi.fn()) {
  render(<DiscordSyncModal connectionId="c1" onSync={onSync} onClose={onClose} />);
  await screen.findByText('lounge');
  return { onSync, onClose };
}

function pickPartners() {
  fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'Partners' } });
  fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
}

beforeEach(() => {
  channels.mockReset();
  channels.mockResolvedValue({ channels: LIST });
});

describe('DiscordSyncModal', () => {
  it('ticks new channels, locks connected ones and leaves earlier left-out ones unticked', async () => {
    await open();
    const box = (name: string) => screen.getByText(name).closest('label')!.querySelector('input')!;
    expect(box('general')).toBeChecked();
    expect(box('general')).toBeDisabled();
    expect(box('lounge')).toBeChecked();
    expect(box('ideas')).toBeChecked();
    expect(box('news')).not.toBeChecked();
    expect(screen.getByText('Already connected')).toBeInTheDocument();
    expect(screen.getByText('Left out earlier')).toBeInTheDocument();
    expect(screen.getByText('Voice')).toBeInTheDocument();
    expect(screen.getByText('Forum')).toBeInTheDocument();
  });

  it('marks a channel the bot cannot post in and leaves it unticked', async () => {
    await open();
    expect(screen.getByText('staff').closest('label')!.querySelector('input')!).not.toBeChecked();
    expect(screen.getByText('Bot has no access')).toBeInTheDocument();
  });

  it('sends only the newly ticked channels once an audience is picked', async () => {
    const { onSync } = await open();
    const button = screen.getByRole('button', { name: 'Connect 2 channels' });
    expect(button).toBeDisabled();
    pickPartners();
    fireEvent.click(screen.getByText('lounge'));
    expect(screen.getByRole('button', { name: 'Connect 1 channel' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Connect 1 channel' }));
    expect(onSync).toHaveBeenCalledWith(['Partners'], 'live', ['f1']);
  });

  it('Select none and Select all change every channel that is not connected yet', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Select none' }));
    expect(screen.getByRole('button', { name: 'Connect 0 channels' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByRole('button', { name: 'Connect 4 channels' })).toBeInTheDocument();
  });

  it('can connect as a test channel with no audience', async () => {
    const { onSync } = await open();
    fireEvent.click(screen.getByLabelText(/^Test/));
    fireEvent.click(screen.getByRole('button', { name: 'Connect 2 channels' }));
    expect(onSync).toHaveBeenCalledWith([], 'test', ['v1', 'f1']);
  });

  it('draws the connect button with the shared primary style, not the pale accent colour', async () => {
    await open();
    const button = screen.getByRole('button', { name: /^Connect \d+ channels?$/ });
    expect(button).toHaveClass('btn', 'btn-primary');
    expect(button.getAttribute('style') ?? '').not.toContain('--accent');
  });

  it('says so and offers to try again when the channels cannot be loaded', async () => {
    channels.mockReset();
    channels.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ channels: LIST });
    render(<DiscordSyncModal connectionId="c1" onSync={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('lounge')).toBeInTheDocument());
  });

  it('closes on Cancel', async () => {
    const { onClose } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
