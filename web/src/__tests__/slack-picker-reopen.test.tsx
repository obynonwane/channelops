import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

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

  it('gives a step by step guide for a private channel the app has not been added to', async () => {
    render(<IntegrationsPage />);
    await waitFor(() => expect(screen.getByText('#ops')).toBeTruthy());
    expect(screen.getByText("Don't see a private channel?")).toBeTruthy();
    expect(screen.getByText('Choose Add apps and pick this app.')).toBeTruthy();
    const ops = screen.getByText('#ops').closest('label') as HTMLElement;
    expect((ops.querySelector('input') as HTMLInputElement).disabled).toBe(false);
  });

  it('reloads the list of Slack apps when the picker closes, so channel counts are current', async () => {
    const fetchMock = vi.mocked(fetch);
    const appListCalls = () =>
      fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/connections?platform=slack')).length;
    render(<IntegrationsPage />);
    await waitFor(() => expect(screen.getByText('#ops')).toBeTruthy());
    const before = appListCalls();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(appListCalls()).toBeGreaterThan(before));
  });
});
