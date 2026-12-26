import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

const asked: string[] = [];
const active = {
  ...{ id: 'a1', name: 'Live Hub', platform: 'slack', status: 'active', channels: [], channelCount: 0 },
};
const pending = {
  id: 'p1',
  name: 'Acme Partner Hub',
  platform: 'slack',
  status: 'pending',
  channels: [],
  channelCount: 0,
};
vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string) => {
    asked.push(url);
    const slackList = url.endsWith('/api/connectors/slack/connections');
    return {
      ok: true,
      status: 200,
      json: async () => ({ connections: slackList ? [pending, active] : [], channels: [], groups: [], request: null }),
      text: async () => '',
    };
  }),
);

import IntegrationsPage from '../app/(app)/settings/integrations/page';

describe('a Slack app that is not installed yet', () => {
  it('is not listed as a connected workspace, and no permission check is made for it', async () => {
    render(<IntegrationsPage />);
    await screen.findByText('Integrations');
    await waitFor(() => expect(asked.some((u) => u.includes('/connections/a1/scope-check'))).toBe(true));
    expect(screen.getAllByRole('button', { name: 'Choose channels' })).toHaveLength(1);
    expect(asked.some((u) => u.includes('/connections/p1/scope-check'))).toBe(false);
  });
});
