import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('connected=slack&id=c1&already=1'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/integrations',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: null }) }));

const slackChannels = [
  { id: 'C1', name: 'general', is_member: true, is_private: false, is_ext_shared: false, added: true },
  { id: 'C2', name: 'random', is_member: true, is_private: false, is_ext_shared: false, added: false },
  { id: 'G1', name: 'board', is_member: false, is_private: true, is_ext_shared: false, added: false },
  { id: 'G2', name: 'ops', is_member: true, is_private: true, is_ext_shared: false, added: false },
];

vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string) => {
    const body = url.endsWith('/slack/connections/c1/channels')
      ? { channels: slackChannels }
      : { connections: [], channels: [], groups: [], request: null };
    return { ok: true, status: 200, json: async () => body, text: async () => '' };
  }),
);

import IntegrationsPage from '../app/(app)/settings/integrations/page';

describe('Slack connect, second time', () => {
  it('says the workspace was already connected and ticks only the channels already added', async () => {
    render(<IntegrationsPage />);
    await screen.findByText('This Slack workspace was already connected. Its access has been refreshed.');
    await waitFor(() => expect(screen.getByText('#general')).toBeTruthy());
    const [general, random] = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(general?.checked).toBe(true);
    expect(random?.checked).toBe(false);
    expect(screen.getByText('Import 0 channels')).toBeTruthy();
  });

  it('asks for the app to be invited first to a private channel it is not in', async () => {
    render(<IntegrationsPage />);
    await waitFor(() => expect(screen.getByText('#board')).toBeTruthy());
    const row = screen.getByText('#board').closest('label') as HTMLElement;
    expect((row.querySelector('input') as HTMLInputElement).disabled).toBe(true);
    expect(row.textContent).toContain('Invite the app first');
    const ops = screen.getByText('#ops').closest('label') as HTMLElement;
    expect((ops.querySelector('input') as HTMLInputElement).disabled).toBe(false);
    expect(ops.textContent).not.toContain('Invite the app first');
  });
});
