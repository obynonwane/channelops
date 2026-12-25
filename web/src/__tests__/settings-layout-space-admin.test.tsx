import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const me = vi.fn();
const replace = vi.fn();
let pathname = '/settings/webhooks';
let space: { id: string; myRole: string | null } | null = { id: 's-1', myRole: 'space_admin' };
let loaded = true;

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), usePathname: () => pathname }));
vi.mock('../lib/api', () => ({ auth: { me: (...a: unknown[]) => me(...a) } }));
vi.mock('../components/SettingsNav', () => ({ SettingsNav: () => <nav>Settings menu</nav> }));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpace: space, spacesLoaded: loaded }),
}));

import SettingsLayout from '../app/(app)/settings/layout';

beforeEach(() => {
  me.mockReset();
  replace.mockReset();
  pathname = '/settings/webhooks';
  space = { id: 's-1', myRole: 'space_admin' };
  loaded = true;
});
afterEach(cleanup);

describe('settings area for Space Admins', () => {
  it('lets an Org Admin into every settings page, with the menu', async () => {
    me.mockResolvedValue({ orgRole: 'org_admin' });
    pathname = '/settings/security';
    render(<SettingsLayout>page body</SettingsLayout>);
    expect(await screen.findByText('page body')).toBeTruthy();
    expect(screen.getByText('Settings menu')).toBeTruthy();
  });

  it.each(['/settings/webhooks', '/settings/endpoint-monitors'])(
    'lets a Space Admin of the active Space into %s without the organisation menu',
    async (path) => {
      me.mockResolvedValue({ orgRole: null });
      pathname = path;
      render(<SettingsLayout>page body</SettingsLayout>);
      expect(await screen.findByText('page body')).toBeTruthy();
      expect(screen.queryByText('Settings menu')).toBeNull();
      expect(screen.getByRole('link', { name: /space settings/i }).getAttribute('href')).toBe('/spaces/s-1/settings');
      expect(replace).not.toHaveBeenCalled();
    },
  );

  it('keeps a Space Admin out of the other settings pages', async () => {
    me.mockResolvedValue({ orgRole: null });
    pathname = '/settings/security';
    render(<SettingsLayout>page body</SettingsLayout>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/spaces'));
    expect(screen.queryByText('page body')).toBeNull();
  });

  it('keeps an Operator out of the webhooks page', async () => {
    me.mockResolvedValue({ orgRole: null });
    space = { id: 's-1', myRole: 'space_operator' };
    render(<SettingsLayout>page body</SettingsLayout>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/spaces'));
    expect(screen.queryByText('page body')).toBeNull();
  });

  it('waits for the Spaces to load before deciding', async () => {
    me.mockResolvedValue({ orgRole: null });
    loaded = false;
    render(<SettingsLayout>page body</SettingsLayout>);
    await Promise.resolve();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText('page body')).toBeNull();
  });
});
