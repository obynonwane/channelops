import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

let botLeft = true;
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
      return { ok: true, status: 200, json: async () => ({ removed: true, botLeft }) };
    }
    if (url.endsWith('/telegram/connections')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          connections: [{ id: 't1', name: '@bot', channels: [{ id: 'g1', name: 'Partners', env: 'live' }] }],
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
  calls.length = 0;
});

describe('removing a Telegram group', () => {
  it('asks first, then removes the group and says the bot left', async () => {
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(calls.some((c) => c.includes('/remove'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await screen.findByText('Removed. ChannelOps left the group.');
    expect(calls.some((c) => c.startsWith('POST') && c.endsWith('/telegram/channels/g1/remove'))).toBe(true);
  });

  it('tells the owner to remove the bot in Telegram when it could not leave', async () => {
    botLeft = false;
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() =>
      expect(
        screen.getByText(/Telegram would not let ChannelOps leave, so remove the bot from the group in Telegram/),
      ).toBeTruthy(),
    );
  });
});
