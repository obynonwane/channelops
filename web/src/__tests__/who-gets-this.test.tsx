import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ listAll: vi.fn() }));
vi.mock('../lib/connections-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectionsApi: api,
}));

import WhoGetsThis from '../components/WhoGetsThis';
import SendSummaryLine from '../components/SendSummaryLine';
import SpaceChoice from '../components/SpaceChoice';
import type { SendTo } from '../components/SendToPicker';
import type { Channel } from '../lib/api';

beforeEach(() => api.listAll.mockResolvedValue([]));
afterEach(cleanup);

const ch = (id: string, name: string, platform: string, audiences: string[]): Channel => ({
  id,
  name,
  platform,
  env: 'live',
  externalId: id,
  audiences: audiences.map((a) => ({ id: a.toLowerCase(), name: a })),
});
const channels = [ch('c1', 'alpha', 'slack', ['Validators']), ch('c2', 'beta', 'telegram', ['Validators'])];

const card = (value: SendTo) =>
  render(<WhoGetsThis channels={channels} value={value} onChange={vi.fn()} via={{}} onViaChange={vi.fn()} />);

describe('Who gets this card', () => {
  it('is one titled card with the three choices as a group', () => {
    card({ mode: 'all', audienceIds: [], channelIds: [] });
    expect(screen.getByRole('heading', { name: 'Who gets this' })).toBeTruthy();
    const group = screen.getByRole('radiogroup', { name: 'Send to' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
  });

  it('keeps the hidden radio inputs inside their labels so they cannot stretch the page', () => {
    card({ mode: 'all', audienceIds: [], channelIds: [] });
    for (const radio of screen.getAllByRole('radio')) {
      expect((radio.closest('label') as HTMLElement).style.position).toBe('relative');
    }
  });

  it('shows each channel with a platform mark and its audiences', async () => {
    card({ mode: 'channels', audienceIds: [], channelIds: [] });
    const row = (await screen.findByRole('checkbox', { name: 'beta' })).closest('li') as HTMLElement;
    expect(row.querySelector('[data-platform="telegram"]')).not.toBeNull();
    expect(within(row).getByText('Telegram')).toBeTruthy();
    expect(within(row).getByText('Validators')).toBeTruthy();
  });

  it('keeps the picked count, Clear all and One from each audience in one footer', async () => {
    card({ mode: 'channels', audienceIds: [], channelIds: ['c1'] });
    const footer = await screen.findByRole('group', { name: 'Your picks' });
    expect(within(footer).getByText('1 picked')).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'Clear all' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'One from each audience' })).toBeTruthy();
  });

  it('shows the sender row only when there is a choice', async () => {
    card({ mode: 'all', audienceIds: [], channelIds: [] });
    await waitFor(() => expect(api.listAll).toHaveBeenCalled());
    expect(screen.queryByText(/messages through/)).toBeNull();
  });

  it('shows the sender row when an own Slack app exists', async () => {
    api.listAll.mockImplementation((p: string) =>
      Promise.resolve(
        p === 'slack'
          ? [{ id: 'a', platform: 'slack', name: 'Acme', status: 'active', shared: false, look: { displayName: null } }]
          : [],
      ),
    );
    card({ mode: 'all', audienceIds: [], channelIds: [] });
    expect(await screen.findByLabelText(/Send Slack messages through/)).toBeTruthy();
  });
});

describe('SendSummaryLine', () => {
  it('shows the summary, and the reason when the button is off', () => {
    render(<SendSummaryLine summary="Sending to 2 channels" reason="Add a title and a message first" />);
    expect(screen.getByText('Sending to 2 channels')).toBeTruthy();
    expect(screen.getByText('Add a title and a message first')).toBeTruthy();
  });

  it('shows no reason when the button is on', () => {
    render(<SendSummaryLine summary="Sending to 2 channels" reason={null} />);
    expect(screen.queryByText(/first/)).toBeNull();
  });
});

describe('SendSummaryLine without a summary', () => {
  it('shows only the reason, tied to its id', () => {
    render(<SendSummaryLine summary={null} reason="Connect a channel first" reasonId="why" />);
    expect(screen.getByText('Connect a channel first').getAttribute('id')).toBe('why');
    expect(screen.queryByText(/Sending to/)).toBeNull();
  });
});

describe('SpaceChoice', () => {
  const spaces = [
    { id: 's1', name: 'Default' },
    { id: 's2', name: 'Ops' },
  ];

  it('with several Spaces shows the dropdown and no "Sending in" line', () => {
    render(<SpaceChoice spaces={spaces} value="s1" disabled={false} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Space' })).toBeTruthy();
    expect(screen.queryByText(/Sending in/)).toBeNull();
  });

  it('with one Space shows the line and no dropdown', () => {
    render(<SpaceChoice spaces={[spaces[0]!]} value="s1" disabled={false} onChange={vi.fn()} />);
    expect(screen.getByText('Sending in: Default')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
