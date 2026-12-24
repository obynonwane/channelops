import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const pickerPage = vi.fn();
const importChannels = vi.fn();

vi.mock('../lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/api')>();
  return {
    ...original,
    connectors: {
      ...original.connectors,
      slack: {
        ...original.connectors.slack,
        pickerPage: (...a: unknown[]) => pickerPage(...a),
        importChannels: (...a: unknown[]) => importChannels(...a),
      },
    },
  };
});
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../components/AudiencePicker', () => ({ default: () => <div>audiences</div> }));

import ConnectionChannels from '../components/ConnectionChannels';
import SlackChannelPicker from '../components/SlackChannelPicker';

const pick = (n: number, added = false) => ({
  id: `S${n}`,
  name: `slack-${n}`,
  is_member: true,
  is_private: false,
  is_ext_shared: false,
  added,
});

beforeEach(() => {
  pickerPage.mockReset();
  importChannels.mockReset();
});
afterEach(cleanup);

describe('a connection card', () => {
  it('shows a count and a link to the Channels page for that connection', () => {
    render(<ConnectionChannels platform="slack" connectionId="conn-1" count={1240} />);
    expect(screen.getByText('1,240 channels')).toBeTruthy();
    const link = screen.getByRole('link', { name: /Manage channels/ });
    expect(link.getAttribute('href')).toBe('/channels?platform=slack&connectionId=conn-1');
  });

  it('says group, and groups, for Telegram, with the bot name when asked', () => {
    const { rerender } = render(
      <ConnectionChannels platform="telegram" connectionId="t" count={1} noun="groups" label="@acme_bot" />,
    );
    expect(screen.getByText('1 group')).toBeTruthy();
    expect(screen.getByText(/@acme_bot/)).toBeTruthy();
    rerender(<ConnectionChannels platform="telegram" connectionId="t" count={5} noun="groups" />);
    expect(screen.getByText('5 groups')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Manage groups/ })).toBeTruthy();
  });

  it('still offers the link when the platform gives no count', () => {
    render(<ConnectionChannels platform="discord" connectionId="d" count={undefined} />);
    expect(screen.queryByText(/channels$/)).toBeNull();
    expect(screen.getByRole('link', { name: /Manage channels/ }).getAttribute('href')).toBe(
      '/channels?platform=discord&connectionId=d',
    );
  });

  it('flags a card that has a disconnected channel', () => {
    render(<ConnectionChannels platform="telegram" connectionId="t" count={1} needsAttention />);
    expect(screen.getByText(/needs attention/)).toBeTruthy();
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
