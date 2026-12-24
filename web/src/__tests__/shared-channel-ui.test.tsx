import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('connected=slack&id=c1'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

const slackChannels = [
  { id: 'C1', name: 'general', is_member: true, is_private: false, is_ext_shared: false, added: false },
  { id: 'C2', name: 'partners', is_member: true, is_private: true, is_ext_shared: true, added: false },
];

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string) => {
    const body = url.endsWith('/slack/connections/c1/channels')
      ? { channels: slackChannels }
      : url.includes('/telegram/connections/t1/connected-channels')
        ? {
            channels: [{ id: 'g1', name: 'Binance and Polygon', env: 'live', isShared: true }],
            nextCursor: null,
            total: 1,
          }
        : url.endsWith('/telegram/connections')
          ? {
              connections: [
                {
                  id: 't1',
                  name: 'Telegram',
                  channelCount: 1,
                  channels: [{ id: 'g1', name: 'Binance and Polygon', env: 'live', isShared: true }],
                },
              ],
            }
          : { connections: [], channels: [], groups: [], request: null };
    return { ok: true, status: 200, json: async () => body, text: async () => '' };
  }),
);

import ConnectionChannels from '../components/ConnectionChannels';
import { SharedGroupNotice } from '../components/SharedGroupNotice';
import IntegrationsPage from '../app/(app)/settings/integrations/page';

describe('Shared tag on a connection', () => {
  it('marks a shared channel and no other', () => {
    render(
      <ConnectionChannels
        channels={[
          { id: '1', name: '#polygon-binance', env: 'live', isShared: true },
          { id: '2', name: '#own', env: 'live', isShared: false },
        ]}
        emptyHint="none"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /2 channels/ }));
    expect(screen.getAllByText('Shared')).toHaveLength(1);
  });
});

describe('Telegram group another customer uses', () => {
  it('says so in plain words and never names the other customer', () => {
    render(<SharedGroupNotice />);
    expect(
      screen.getByText('Another ChannelOps customer also uses this group. Messages you send show your company name.'),
    ).toBeTruthy();
  });
});

describe('Telegram card on the Integrations page', () => {
  it('tags a group another customer also uses', async () => {
    render(<IntegrationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /groups? ▸/ }));
    await screen.findByText('Binance and Polygon');
    expect(screen.getAllByText('Shared').length).toBeGreaterThan(0);
  });
});

describe('Slack picker with a shared channel', () => {
  it('labels it, helps find hidden channels, and warns once a shared channel is ticked', async () => {
    render(<IntegrationsPage />);
    await screen.findByText('#partners');
    expect(screen.getByText('Shared with another company')).toBeTruthy();
    expect(screen.getByText(/Don't see a private or shared channel\?/)).toBeTruthy();
    const warning = /People from another company can read what you send to shared channels/;
    expect(screen.queryByText(warning)).toBeNull();
    fireEvent.click(screen.getByText('#partners').closest('label')!.querySelector('input')!);
    expect(screen.getByText(warning)).toBeTruthy();
    fireEvent.click(screen.getByText('#partners').closest('label')!.querySelector('input')!);
    expect(screen.queryByText(warning)).toBeNull();
  });
});
