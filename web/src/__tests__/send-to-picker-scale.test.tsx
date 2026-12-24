import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import SendToPicker, { type SendTo } from '../components/SendToPicker';

const api = vi.hoisted(() => ({
  pick: vi.fn(),
  summary: vi.fn(),
  recent: vi.fn(),
  onePerAudience: vi.fn(),
}));

vi.mock('../lib/api', () => ({ channels: api }));

afterEach(cleanup);

const row = (i: number) => ({
  id: `c${i}`,
  name: `chan-${String(i).padStart(3, '0')}`,
  platform: i % 2 ? 'slack' : 'telegram',
  workspaceName: 'Acme',
  audiences: [{ id: 'a1', name: 'Validators' }],
});
const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i));

const bigSummary = {
  total: 120,
  platforms: ['slack', 'telegram'],
  audiences: [{ id: 'a1', name: 'Validators', channelCount: 120 }],
};

beforeEach(() => {
  api.pick.mockReset();
  api.summary.mockReset();
  api.recent.mockReset();
  api.onePerAudience.mockReset();
  api.summary.mockResolvedValue(bigSummary);
  api.recent.mockResolvedValue({ channels: [] });
  api.pick.mockImplementation(async (p: { q?: string; cursor?: string }) => {
    if (p.q === 'zzz') return { channels: [], total: 0, nextCursor: null };
    if (p.q) return { channels: [row(900)], total: 1, nextCursor: null };
    if (p.cursor) return { channels: rows(51, 100), total: 120, nextCursor: 'n2' };
    return { channels: rows(1, 50), total: 120, nextCursor: 'n1' };
  });
});

let latest: SendTo = { mode: 'channels', audienceIds: [], channelIds: [] };
function Harness({ initial }: { initial?: SendTo }) {
  const [value, setValue] = useState<SendTo>(initial ?? { mode: 'channels', audienceIds: [], channelIds: [] });
  latest = value;
  return <SendToPicker spaceId="s1" value={value} onChange={setValue} />;
}

const tick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }));

describe('SendToPicker in a large Space', () => {
  it('shows search, the two filters and how many of the channels are on screen', async () => {
    render(<Harness />);
    expect(await screen.findByRole('searchbox', { name: 'Search channels' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Audience' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Platform' })).toBeTruthy();
    expect(await screen.findByText('Showing 50 of 120')).toBeTruthy();
  });

  it('sends the search about 250 ms after the last keystroke, not on every key', async () => {
    render(<Harness />);
    const box = await screen.findByRole('searchbox', { name: 'Search channels' });
    await screen.findByText('Showing 50 of 120');
    api.pick.mockClear();
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.change(box, { target: { value: 'ab' } });
    expect(api.pick).not.toHaveBeenCalled();
    await waitFor(() => expect(api.pick).toHaveBeenCalledTimes(1));
    expect(api.pick).toHaveBeenCalledWith(expect.objectContaining({ spaceId: 's1', q: 'ab' }));
  });

  it('"Show more" adds the next page after the first', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('chan-051')).toBeTruthy();
    expect(screen.getByText('chan-001')).toBeTruthy();
    expect(api.pick).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'n1' }));
    expect(await screen.findByText('Showing 100 of 120')).toBeTruthy();
  });

  it('filters by audience and by platform', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    fireEvent.change(screen.getByRole('combobox', { name: 'Audience' }), { target: { value: 'a1' } });
    await waitFor(() => expect(api.pick).toHaveBeenLastCalledWith(expect.objectContaining({ audienceId: 'a1' })));
    fireEvent.change(screen.getByRole('combobox', { name: 'Platform' }), { target: { value: 'slack' } });
    await waitFor(() => expect(api.pick).toHaveBeenLastCalledWith(expect.objectContaining({ platform: 'slack' })));
  });

  it('keeps a picked channel in the picked row after a search that no longer lists it, and removes it from there', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    tick('chan-001');
    expect(screen.getByText('1 picked')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search channels' }), { target: { value: 'other' } });
    await screen.findByText('chan-900');
    expect(screen.queryByRole('checkbox', { name: 'chan-001' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove chan-001' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove chan-001' }));
    expect(latest.channelIds).toEqual([]);
  });

  it('"Clear all" empties the picks', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    tick('chan-001');
    tick('chan-002');
    expect(screen.getByText('2 picked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(latest.channelIds).toEqual([]);
  });

  it('says so when nothing matches', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search channels' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('No channels match. Clear the search or the filters.')).toBeTruthy();
  });

  it('shows each channel once with its audiences beside it', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    expect(screen.getAllByText('chan-001')).toHaveLength(1);
    expect(screen.getAllByText(/Validators/).length).toBeGreaterThan(0);
  });

  it('offers recently used channels and one tap adds them', async () => {
    api.recent.mockResolvedValue({ channels: [{ id: 'r1', name: 'recent-one', platform: 'slack' }] });
    render(<Harness />);
    expect(await screen.findByText('Recently used')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'recent-one' }));
    expect(latest.channelIds).toEqual(['r1']);
  });

  it('"One from each audience" replaces the picks with what the server chooses', async () => {
    api.onePerAudience.mockResolvedValue({ channels: [{ id: 'x1', name: 'x-chan' }] });
    render(<Harness />);
    await screen.findByText('chan-001');
    tick('chan-001');
    fireEvent.click(screen.getByRole('button', { name: 'One from each audience' }));
    await waitFor(() => expect(latest.channelIds).toEqual(['x1']));
    expect(screen.getByRole('button', { name: 'Remove x-chan' })).toBeTruthy();
  });
});

describe('SendToPicker when the server does not answer', () => {
  it('says so and offers Try again when the summary fails', async () => {
    api.summary.mockRejectedValueOnce(new Error('down'));
    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('searchbox', { name: 'Search channels' })).toBeTruthy();
  });

  it('says so when "One from each audience" fails and keeps the picks', async () => {
    api.onePerAudience.mockRejectedValue(new Error('down'));
    render(<Harness />);
    await screen.findByText('chan-001');
    tick('chan-001');
    fireEvent.click(screen.getByRole('button', { name: 'One from each audience' }));
    expect(await screen.findByText('Could not choose channels. Try again.')).toBeTruthy();
    expect(latest.channelIds).toEqual(['c1']);
  });
});

describe('SendToPicker in a small Space', () => {
  beforeEach(() => {
    api.summary.mockResolvedValue({
      total: 3,
      platforms: ['slack'],
      audiences: [{ id: 'a1', name: 'Validators', channelCount: 3 }],
    });
    api.pick.mockResolvedValue({ channels: rows(1, 3), total: 3, nextCursor: null });
  });

  it('lists the channels with no search, filters or paging, and no picked row until something is picked', async () => {
    render(<Harness />);
    await screen.findByText('chan-001');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Audience' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(screen.queryByText(/picked/)).toBeNull();
    tick('chan-002');
    expect(screen.getByText('1 picked')).toBeTruthy();
  });
});

describe('SendToPicker with a ready-made list (a reminder tied to an announcement)', () => {
  it('searches the list in the browser without asking the server', async () => {
    const list = rows(1, 12);
    render(
      <SendToPicker
        channels={list}
        value={{ mode: 'channels', audienceIds: [], channelIds: [] }}
        onChange={() => undefined}
      />,
    );
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search channels' }), { target: { value: 'chan-011' } });
    await waitFor(() => expect(screen.queryByText('chan-001')).toBeNull());
    expect(screen.getByText('chan-011')).toBeTruthy();
    expect(api.pick).not.toHaveBeenCalled();
    expect(api.summary).not.toHaveBeenCalled();
  });
});
