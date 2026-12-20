import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const replace = vi.fn();
let search = 'connected=slack&id=c1';
let channelsReply: { ok: boolean; body: unknown } = { ok: true, body: { channels: [] } };

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string) => {
    if (url.endsWith('/slack/connections/c1/channels')) {
      return { ok: channelsReply.ok, status: channelsReply.ok ? 200 : 404, json: async () => channelsReply.body };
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
  replace.mockReset();
  search = 'connected=slack&id=c1';
  channelsReply = { ok: true, body: { channels: [] } };
});

describe('arriving from Slack', () => {
  it('clears the return parameters from the address, so a refresh does not replay the connect step', async () => {
    render(<IntegrationsPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings/integrations'));
  });

  it('keeps other parameters in the address', async () => {
    search = 'connected=slack&id=c1&platform=telegram';
    render(<IntegrationsPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings/integrations?platform=telegram'));
  });

  it('shows neither the banner nor the channel window when the page is opened without the return parameters', async () => {
    search = '';
    render(<IntegrationsPage />);
    await screen.findByText('Integrations');
    expect(screen.queryByText(/connected\. Syncing channels/)).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Select channels to import' })).toBeNull();
  });

  it('drops the banner once the channel window is closed', async () => {
    channelsReply = {
      ok: true,
      body: {
        channels: [
          { id: 'C1', name: 'general', is_member: true, is_private: false, is_ext_shared: false, added: false },
        ],
      },
    };
    render(<IntegrationsPage />);
    await screen.findByText('Slack connected. Syncing channels…');
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(screen.queryByText(/connected\. Syncing channels/)).toBeNull());
  });

  it('says a failed load in the window itself and offers Close, not an Import button for nothing', async () => {
    channelsReply = { ok: false, body: { error: 'Connection not found' } };
    render(<IntegrationsPage />);
    const dialog = await screen.findByRole('dialog', { name: 'Select channels to import' });
    await waitFor(() => expect(dialog.textContent).toContain('Could not load the channels. Try again.'));
    expect(dialog.textContent).not.toContain('No channels found');
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Select channels to import' })).toBeNull());
  });
});
