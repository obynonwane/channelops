import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

let botLeft = true;
let groupShared = false;
let removed = false;
const calls: string[] = [];

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string, init?: { method?: string }) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.endsWith('/telegram/channels/g1/remove')) {
      return {
        ok: true,
        status: 200,
        json: async () => {
          removed = true;
          return { removed: true, botLeft, groupShared };
        },
      };
    }
    if (url.includes('/telegram/connections/t1/connected-channels')) {
      const rows = removed ? [] : [{ id: 'g1', name: 'Partners', env: 'live' }];
      return { ok: true, status: 200, json: async () => ({ channels: rows, nextCursor: null, total: rows.length }) };
    }
    if (url.endsWith('/telegram/connections')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          connections: [
            {
              id: 't1',
              name: '@bot',
              channelCount: removed ? 0 : 1,
              channels: removed ? [] : [{ id: 'g1', name: 'Partners', env: 'live' }],
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ connections: [], channels: [], groups: [], request: null }),
      text: async () => '',
    };
  }),
);

import IntegrationsPage from '../app/(app)/settings/integrations/page';

beforeEach(() => {
  botLeft = true;
  groupShared = false;
  removed = false;
  calls.length = 0;
});

describe('removing a Telegram group', () => {
  it('asks first, then removes the group and says the bot left', async () => {
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /groups? ▸/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(calls.some((c) => c.includes('/remove'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await screen.findByText('Removed. ChannelOps left the group.');
    expect(calls.some((c) => c.startsWith('POST') && c.endsWith('/telegram/channels/g1/remove'))).toBe(true);
  });

  it('tells the owner to remove the bot in Telegram when it could not leave', async () => {
    botLeft = false;
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /groups? ▸/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() =>
      expect(
        screen.getByText(/Telegram would not let ChannelOps leave, so remove the bot from the group in Telegram/),
      ).toBeTruthy(),
    );
  });
});

describe('removing a group another organisation also uses', () => {
  it('says the bot stays, and the message survives the group leaving the list', async () => {
    botLeft = false;
    groupShared = true;
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /groups? ▸/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await screen.findByText(/another organisation still uses this group, so the bot stays/i);
  });
});
