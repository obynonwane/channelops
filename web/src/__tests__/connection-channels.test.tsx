import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const connectedChannels = vi.fn();
const pickerPage = vi.fn();
const importChannels = vi.fn();

vi.mock('../lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/api')>();
  return {
    ...original,
    connectors: {
      ...original.connectors,
      connectedChannels: (...a: unknown[]) => connectedChannels(...a),
      slack: {
        ...original.connectors.slack,
        pickerPage: (...a: unknown[]) => pickerPage(...a),
        importChannels: (...a: unknown[]) => importChannels(...a),
      },
    },
  };
});
vi.mock('../components/AudiencePicker', () => ({ default: () => <div>audiences</div> }));

import ConnectionChannels from '../components/ConnectionChannels';
import SlackChannelPicker from '../components/SlackChannelPicker';

const channel = (n: number) => ({ id: `c${n}`, name: `team-${n}`, env: 'live', healthStatus: 'connected' });
const pick = (n: number, added = false) => ({
  id: `S${n}`,
  name: `slack-${n}`,
  is_member: true,
  is_private: false,
  is_ext_shared: false,
  added,
});

beforeEach(() => {
  connectedChannels.mockReset();
  pickerPage.mockReset();
  importChannels.mockReset();
});
afterEach(cleanup);

describe('a connection card', () => {
  const preview = [1, 2, 3, 4, 5].map(channel);

  it('shows only a count, lists nothing and loads nothing until opened', () => {
    render(
      <ConnectionChannels
        channels={preview}
        emptyHint="none"
        all={{ platform: 'slack', connectionId: 'conn-1', total: 1240 }}
      />,
    );
    expect(screen.getByRole('button', { name: /1,240 channels/ })).toBeTruthy();
    expect(screen.queryByText('team-1')).toBeNull();
    expect(connectedChannels).not.toHaveBeenCalled();
  });

  it('says group, and groups, for Telegram, with the bot name when asked', () => {
    const { rerender } = render(
      <ConnectionChannels channels={[channel(1)]} emptyHint="" noun="groups" label="@acme_bot" />,
    );
    expect(screen.getByRole('button', { name: '@acme_bot · 1 group ▸' })).toBeTruthy();
    rerender(<ConnectionChannels channels={preview} emptyHint="" noun="groups" />);
    expect(screen.getByRole('button', { name: '5 groups ▸' })).toBeTruthy();
  });

  it('lists the channels it was given when opened, and hides them again', () => {
    render(<ConnectionChannels channels={preview} emptyHint="none" onRemove={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /5 channels/ }));
    expect(screen.getByText('team-5')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /5 channels/ }));
    expect(screen.queryByText('team-5')).toBeNull();
  });

  it('flags a card that has a disconnected channel, and labels the search with the noun', async () => {
    connectedChannels.mockResolvedValue({ channels: [channel(1)], nextCursor: null, total: 1 });
    render(
      <ConnectionChannels
        channels={[{ ...channel(1), disconnectedAt: '2026-12-01T00:00:00Z' }]}
        emptyHint=""
        noun="groups"
        all={{ platform: 'telegram', connectionId: 'c', total: 1 }}
      />,
    );
    const toggle = screen.getByRole('button', { name: /needs attention/ });
    fireEvent.click(toggle);
    expect(await screen.findByLabelText('Search groups')).toBeTruthy();
  });

  it('shows the hint, not a count, when there is nothing connected', () => {
    render(<ConnectionChannels channels={[]} emptyHint="No channels yet." />);
    expect(screen.getByText('No channels yet.')).toBeTruthy();
  });

  it('opens a paged, searchable list when the count is clicked', async () => {
    connectedChannels.mockResolvedValue({
      channels: Array.from({ length: 50 }, (_, i) => channel(i + 1)),
      nextCursor: 'next-1',
      total: 120,
    });
    render(
      <ConnectionChannels
        channels={preview}
        emptyHint="none"
        all={{ platform: 'telegram', connectionId: 'conn-9', total: 120 }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /120 channels/ }));
    await waitFor(() => expect(screen.getByText('Showing 50 of 120')).toBeTruthy());
    expect(connectedChannels).toHaveBeenCalledWith('telegram', 'conn-9', { cursor: undefined, q: '' });

    connectedChannels.mockResolvedValueOnce({ channels: [channel(51)], nextCursor: null });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.getByText('team-51')).toBeTruthy());
    expect(connectedChannels).toHaveBeenLastCalledWith('telegram', 'conn-9', { cursor: 'next-1', q: '' });

    connectedChannels.mockResolvedValue({ channels: [channel(7)], nextCursor: null, total: 1 });
    fireEvent.change(screen.getByLabelText(/^Search (channels|groups)$/), { target: { value: 'team-7' } });
    await waitFor(() =>
      expect(connectedChannels).toHaveBeenLastCalledWith('telegram', 'conn-9', { cursor: undefined, q: 'team-7' }),
    );
  });

  it('says so, with Try again, when the list cannot be read', async () => {
    connectedChannels.mockRejectedValue(new Error('down'));
    render(
      <ConnectionChannels
        channels={preview}
        emptyHint="none"
        all={{ platform: 'slack', connectionId: 'c', total: 60 }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /60 channels/ }));
    await waitFor(() => expect(screen.getByText(/Could not load channels/)).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('the Slack channel picker', () => {
  const render1 = () => {
    const onClose = vi.fn();
    render(
      <SlackChannelPicker
        connectionId="conn-1"
        env="live"
        onEnvChange={() => {}}
        audienceNames={['Partners']}
        onAudienceChange={() => {}}
        onClose={onClose}
        onLoadFailed={() => {}}
      />,
    );
    return onClose;
  };

  it('reads one Slack page, then the next with Slack’s cursor, and imports only what is newly ticked', async () => {
    pickerPage.mockResolvedValueOnce({ channels: [pick(1), pick(2, true)], nextCursor: 'slack-2' });
    importChannels.mockResolvedValue({ imported: 2 });
    const onClose = render1();
    await waitFor(() => expect(screen.getByText('#slack-1')).toBeTruthy());
    expect(pickerPage).toHaveBeenCalledTimes(1);
    expect(pickerPage).toHaveBeenCalledWith('conn-1', { cursor: undefined, q: '' });

    pickerPage.mockResolvedValueOnce({ channels: [pick(3)], nextCursor: null });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.getByText('#slack-3')).toBeTruthy());
    expect(pickerPage).toHaveBeenLastCalledWith('conn-1', { cursor: 'slack-2', q: '' });

    const boxes = screen.getAllByRole('checkbox');
    expect((boxes[1] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[2]!);
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 channels' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(importChannels).toHaveBeenCalledWith('conn-1', {
      channelIds: ['S1', 'S3'],
      env: 'live',
      audiences: ['Partners'],
    });
  });

  it('stays open and names a channel that could not be added', async () => {
    pickerPage.mockResolvedValueOnce({ channels: [pick(1), pick(2)], nextCursor: null });
    importChannels.mockResolvedValue({
      imported: 1,
      refused: [{ name: 'slack-2', reason: 'That channel is already added as test.' }],
    });
    const onClose = render1();
    await waitFor(() => expect(screen.getByText('#slack-1')).toBeTruthy());
    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 channels' }));
    await waitFor(() => expect(screen.getByText(/Not added: slack-2/)).toBeTruthy());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('searches Slack by name and starts again from the first page', async () => {
    pickerPage.mockResolvedValue({ channels: [pick(1)], nextCursor: null });
    render1();
    await waitFor(() => expect(screen.getByText('#slack-1')).toBeTruthy());
    pickerPage.mockResolvedValue({ channels: [], nextCursor: null });
    fireEvent.change(screen.getByLabelText(/^Search (channels|groups)$/), { target: { value: 'zzz' } });
    await waitFor(() => expect(screen.getByText('No channels match.')).toBeTruthy());
    expect(pickerPage).toHaveBeenLastCalledWith('conn-1', { cursor: undefined, q: 'zzz' });
  });

  it('shows a plain failure with Try again when Slack cannot be read', async () => {
    pickerPage.mockRejectedValue(new Error('down'));
    const failed = vi.fn();
    render(
      <SlackChannelPicker
        connectionId="conn-1"
        env="live"
        onEnvChange={() => {}}
        audienceNames={[]}
        onAudienceChange={() => {}}
        onClose={() => {}}
        onLoadFailed={failed}
      />,
    );
    await waitFor(() => expect(screen.getByText(/Could not load the channels/)).toBeTruthy());
    expect(failed).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('lets the person keep reading when a search finds nothing in the pages read so far', async () => {
    pickerPage.mockResolvedValueOnce({ channels: [], nextCursor: 'slack-2' });
    render1();
    await waitFor(() => expect(screen.getByText('Nothing yet in the channels read so far.')).toBeTruthy());
    pickerPage.mockResolvedValueOnce({ channels: [pick(9)], nextCursor: null });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.getByText('#slack-9')).toBeTruthy());
  });

  it('does not let an already added channel be unticked', async () => {
    pickerPage.mockResolvedValueOnce({ channels: [pick(1, true)], nextCursor: null });
    render1();
    await waitFor(() => expect(screen.getByText('Already added')).toBeTruthy());
    expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
  });
});
