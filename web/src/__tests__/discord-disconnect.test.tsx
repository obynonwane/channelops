import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

const calls: { url: string; method: string }[] = [];
let removed = false;
const server = {
  id: 'd1',
  name: 'My Gamin Server',
  platform: 'discord',
  status: 'active',
  channels: [],
  channelCount: 0,
};
vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string, init?: { method?: string }) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    if (method === 'DELETE') removed = true;
    const discordList = url.endsWith('/api/connectors/discord/connections') && method === 'GET';
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        connections: discordList && !removed ? [server] : [],
        channels: [],
        groups: [],
        request: null,
      }),
      text: async () => '',
    };
  }),
);

import IntegrationsPage from '../app/(app)/settings/integrations/page';

describe('disconnecting a Discord server', () => {
  it('asks first, disconnects, says the bot stays in the server, and drops the row', async () => {
    render(<IntegrationsPage />);
    await screen.findByText('My Gamin Server');

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        url: expect.stringContaining('/api/connectors/discord/connections/d1'),
        method: 'DELETE',
      }),
    );
    expect(await screen.findByText(/The bot stays in your Discord server/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('My Gamin Server')).toBeNull());
  });
});
