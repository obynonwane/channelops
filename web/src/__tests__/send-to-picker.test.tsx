import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SendToPicker, { type SendTo } from '../components/SendToPicker';
import type { Channel } from '../lib/api';

afterEach(cleanup);

const ch = (id: string, name: string, platform: string, audiences: string[]): Channel => ({
  id,
  name,
  platform,
  env: 'live',
  externalId: id,
  audiences: audiences.map((a) => ({ id: a.toLowerCase(), name: a })),
});

const channels = [
  ch('c1', 'alpha', 'slack', ['Validators']),
  ch('c2', 'beta', 'telegram', ['Validators', 'Exchanges']),
  ch('c3', 'gamma', 'slack', ['Exchanges']),
];

const everyone: SendTo = { mode: 'all', audienceIds: [], channelIds: [] };

function setup(value: SendTo = everyone, extra: Partial<Parameters<typeof SendToPicker>[0]> = {}) {
  const onChange = vi.fn();
  render(<SendToPicker channels={channels} value={value} onChange={onChange} {...extra} />);
  return onChange;
}

describe('SendToPicker', () => {
  it('offers everyone, audiences and specific channels, with everyone first', () => {
    setup();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Everyone',
      'Audiences',
      'Specific channels',
    ]);
    expect((screen.getByRole('radio', { name: 'Everyone' }) as HTMLInputElement).checked).toBe(true);
  });

  it('leaves out Everyone when asked (reminders)', () => {
    setup({ mode: 'audiences', audienceIds: [], channelIds: [] }, { allowEveryone: false });
    expect(screen.queryByRole('radio', { name: 'Everyone' })).toBeNull();
  });

  it('lists each audience once, with how many channels it has', () => {
    setup({ mode: 'audiences', audienceIds: [], channelIds: [] });
    expect(screen.getByRole('checkbox', { name: 'Validators (2 channels)' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Exchanges (2 channels)' })).toBeTruthy();
  });

  it('ticking an audience adds it', () => {
    const onChange = setup({ mode: 'audiences', audienceIds: [], channelIds: [] });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Validators (2 channels)' }));
    expect(onChange).toHaveBeenCalledWith({ mode: 'audiences', audienceIds: ['validators'], channelIds: [] });
  });

  it('switching mode keeps nothing from the other mode', () => {
    const onChange = setup({ mode: 'audiences', audienceIds: ['validators'], channelIds: [] });
    fireEvent.click(screen.getByRole('radio', { name: 'Specific channels' }));
    expect(onChange).toHaveBeenCalledWith({ mode: 'channels', audienceIds: [], channelIds: [] });
  });

  it('ticking a channel adds it, grouped under its audience', () => {
    const onChange = setup({ mode: 'channels', audienceIds: [], channelIds: [] });
    expect(screen.getAllByText('Validators').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('checkbox', { name: /beta/ })[0]!);
    expect(onChange).toHaveBeenCalledWith({ mode: 'channels', audienceIds: [], channelIds: ['c2'] });
  });

  it('"One from each audience" picks one channel per audience, a channel in two audiences counting for both', () => {
    const onChange = setup({ mode: 'channels', audienceIds: [], channelIds: [] });
    fireEvent.click(screen.getByRole('button', { name: 'One from each audience' }));
    const picked = (onChange.mock.calls[0]![0] as SendTo).channelIds;
    expect(picked).toEqual(['c2']);
  });

  it('says when there are no channels to choose from', () => {
    render(<SendToPicker channels={[]} value={everyone} onChange={() => undefined} />);
    expect(screen.getByText('There are no channels in this Space yet.')).toBeTruthy();
  });
});
