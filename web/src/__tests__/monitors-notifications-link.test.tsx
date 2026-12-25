import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const me = vi.fn();

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 's-1', activeSpace: { id: 's-1', name: 'Alpha', myRole: 'space_admin' } }),
}));

import EndpointMonitorsPage from '../app/(app)/settings/endpoint-monitors/page';

beforeEach(() => {
  me.mockReset();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ monitors: [] }) }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('endpoint monitors page: the Notifications link', () => {
  it('is offered to an Org Admin, who can open that page', async () => {
    me.mockResolvedValue({ orgRole: 'org_admin' });
    render(<EndpointMonitorsPage />);
    expect((await screen.findByRole('link', { name: 'Notifications' })).getAttribute('href')).toBe(
      '/settings/notifications',
    );
  });

  it('is left out for a Space Admin, who cannot', async () => {
    me.mockResolvedValue({ orgRole: null });
    render(<EndpointMonitorsPage />);
    await screen.findByText(/Checks run every/);
    expect(screen.queryByRole('link', { name: 'Notifications' })).toBeNull();
  });
});
