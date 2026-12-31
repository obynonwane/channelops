import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

let query = '';
const list = vi.fn();
const update = vi.fn().mockResolvedValue({});
const healthSummary = vi.fn();
const audienceList = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  channels: {
    list: (...a: unknown[]) => list(...a),
    update: (...a: unknown[]) => update(...a),
    healthSummary: (...a: unknown[]) => healthSummary(...a),
  },
  audiences: { list: (...a: unknown[]) => audienceList(...a) },
  auth: { me: vi.fn().mockResolvedValue({ orgRole: 'org_admin' }) },
  smsRegistration: { get: vi.fn().mockResolvedValue(null) },
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query) }));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', showSpaces: false, joinedSpaces: [] }),
}));
const flags = vi.hoisted(() => ({ canRun: true }));
vi.mock('../lib/use-can-run-space', () => ({ useCanRunActiveSpace: () => flags.canRun }));
vi.mock('../components/UnplacedChannels', () => ({ UnplacedChannels: () => null }));
vi.mock('../components/ActiveSpaceLine', () => ({ ActiveSpaceLine: () => null }));
vi.mock('../components/ChannelAudiences', () => ({ default: () => null }));

import * as api from '../lib/api';
import ChannelsPage from '../app/(app)/channels/page';

const channel = (n: number, extra: object = {}) => ({
  id: `c${n}`,
  name: `Channel ${n}`,
  platform: n % 2 ? 'slack' : 'telegram',
  env: 'live',
  externalId: `x${n}`,
  audiences: [],
  healthStatus: 'connected',
  score: 60,
  ...extra,
});

beforeEach(() => {
  query = '';
  list.mockReset();
  healthSummary.mockResolvedValue({
    platforms: [
      { platform: 'slack', total: 2, disconnected: 0 },
      { platform: 'telegram', total: 1, disconnected: 0 },
    ],
  });
  audienceList.mockResolvedValue({ audiences: [{ id: 'a1', name: 'Exchanges', channelCount: 2 }] });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ stats: [] }) }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('channels list', () => {
  it('shows a page with a total and score, then adds the next page', async () => {
    list
      .mockResolvedValueOnce({ channels: [channel(1), channel(2)], nextCursor: 'c1', total: 3 })
      .mockResolvedValueOnce({ channels: [channel(3)], nextCursor: null });
    render(<ChannelsPage />);
    expect(await screen.findByText('Channel 2')).toBeTruthy();
    expect(screen.getAllByText(/Score 60\/100/)).toHaveLength(2);
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Channel 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('asks the server for the search, audience, platform and status, from the first page', async () => {
    list.mockResolvedValue({ channels: [channel(1)], nextCursor: null, total: 1 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 1');
    fireEvent.change(screen.getByRole('combobox', { name: 'Audience' }), { target: { value: 'a1' } });
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ audienceId: 'a1' })));
    fireEvent.change(screen.getByRole('combobox', { name: 'Platform' }), { target: { value: 'slack' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'disconnected' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search channels' }), { target: { value: 'ops' } });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          spaceId: 'space-1',
          audienceId: 'a1',
          platform: 'slack',
          status: 'disconnected',
          q: 'ops',
          cursor: undefined,
        }),
      ),
    );
  });

  it('opens already filtered to one connection when a card links here, and can show all', async () => {
    query = 'platform=slack&connectionId=conn-1';
    list.mockResolvedValue({ channels: [channel(1)], nextCursor: null, total: 1 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 1');
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ platform: 'slack', connectionId: 'conn-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ platform: '', connectionId: '' })),
    );
  });

  const actionsOf = (row: number) => fireEvent.click(screen.getAllByRole('button', { name: /^Actions/ })[row]!);

  it('offers Remove in the row menu for a Slack or Telegram channel only, and asks first', async () => {
    list.mockResolvedValue({
      channels: [channel(1, { platformConnectionId: 'p1' }), channel(3, { platform: 'email' })],
      nextCursor: null,
      total: 2,
    });
    render(<ChannelsPage />);
    await screen.findByText('Channel 1');
    actionsOf(0);
    expect(screen.getByRole('menuitem', { name: 'Remove…' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove…' }));
    expect(screen.getByText(/ChannelOps will stop sending to Channel 1 and leave it/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/will stop sending/)).toBeNull();
    actionsOf(1);
    expect(screen.queryByRole('menuitem', { name: 'Remove…' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Partner kit' })).toBeTruthy();
  });

  it('shows on the row whether partner replies are on, or the channel is send only', async () => {
    list.mockResolvedValue({
      channels: [channel(1, { monitor: true }), channel(2, { sendOnly: true }), channel(4)],
      nextCursor: null,
      total: 3,
    });
    render(<ChannelsPage />);
    await screen.findByText('Channel 1');
    expect(screen.getByText(/Replies on/)).toBeTruthy();
    expect(screen.getByText(/Send only/)).toBeTruthy();
  });

  it('turns partner replies on from the row menu', async () => {
    list.mockResolvedValue({ channels: [channel(2)], nextCursor: null, total: 1 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 2');
    actionsOf(0);
    fireEvent.click(screen.getByRole('menuitem', { name: 'See partner replies' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('c2', { monitor: true }));
  });

  it('names the Discord server under the channel', async () => {
    list.mockResolvedValue({
      channels: [channel(2, { platform: 'discord', workspaceName: 'Test Server' })],
      nextCursor: null,
      total: 1,
    });
    render(<ChannelsPage />);
    await screen.findByText('Channel 2');
    expect(screen.getByText('Discord · Test Server')).toBeTruthy();
  });

  it('offers Change audiences in the row menu, to someone who can run the Space', async () => {
    list.mockResolvedValue({ channels: [channel(2)], nextCursor: null, total: 1 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 2');
    actionsOf(0);
    expect(screen.getByRole('menuitem', { name: 'Change audiences' })).toBeTruthy();
  });

  it('offers no partner replies switch to someone who cannot run the Space', async () => {
    flags.canRun = false;
    try {
      list.mockResolvedValue({ channels: [channel(2)], nextCursor: null, total: 1 });
      render(<ChannelsPage />);
      await screen.findByText('Channel 2');
      actionsOf(0);
      expect(screen.queryByRole('menuitem', { name: 'See partner replies' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Change audiences' })).toBeNull();
      expect(screen.getByRole('menuitem', { name: 'Partner kit' })).toBeTruthy();
    } finally {
      flags.canRun = true;
    }
  });

  it('hides Remove from anyone who is not an organisation admin', async () => {
    (api.auth.me as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ orgRole: null });
    list.mockResolvedValue({ channels: [channel(2)], nextCursor: null, total: 1 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 2');
    actionsOf(0);
    expect(screen.queryByRole('menuitem', { name: 'Remove…' })).toBeNull();
  });

  it('says when nothing matches, and when there are no channels yet', async () => {
    list.mockResolvedValue({ channels: [], nextCursor: null, total: 0 });
    render(<ChannelsPage />);
    expect(await screen.findByText('No channels connected yet.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'connected' } });
    expect(await screen.findByText('No channels match. Clear the search or the filters.')).toBeTruthy();
  });

  it('does not ask for a score of each channel one by one', async () => {
    list.mockResolvedValue({ channels: [channel(1), channel(2)], nextCursor: null, total: 2 });
    render(<ChannelsPage />);
    await screen.findByText('Channel 2');
    const urls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/effectiveness'))).toBe(false);
  });
});
