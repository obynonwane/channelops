import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const push = vi.fn();
const remindersList = vi.fn();
const announcementsList = vi.fn();
const session = vi.fn();
const me = vi.fn();
const replace = vi.fn();
let pathname = '/dashboard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }), usePathname: () => pathname }));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 'space-1' }) }));
vi.mock('../lib/use-can-run-space', () => ({ useCanRunActiveSpace: () => true }));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  reminders: { list: (...a: unknown[]) => remindersList(...a) },
  announcements: { list: (...a: unknown[]) => announcementsList(...a) },
  auth: { session: (...a: unknown[]) => session(...a), me: (...a: unknown[]) => me(...a) },
}));

import RemindersPage from '../app/(app)/reminders/page';
import AnnouncementsPage from '../app/(app)/announcements/page';
import { AuthGuard } from '../components/AuthGuard';

const assign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  pathname = '/dashboard';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...window.location,
      set href(v: string) {
        assign(v);
      },
    },
  });
  session.mockResolvedValue({ user: { id: 'u1' } });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ orgSetupComplete: true }) }),
  );
});
afterEach(cleanup);

describe('rows open without a page load', () => {
  it('a reminder row goes through the router and its title is a real link', async () => {
    remindersList.mockResolvedValue({
      reminders: [
        {
          id: 'r1',
          spaceId: 'space-1',
          title: 'Check one',
          message: 'm',
          status: 'active',
          intervalHours: 24,
          deadlineAt: null,
          maxSends: 5,
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      nextCursor: null,
      total: 1,
    });
    render(<RemindersPage />);
    const title = await screen.findByText('Check one');
    expect(title.closest('a')?.getAttribute('href')).toBe('/reminders/r1');
    fireEvent.click(title.closest('tr')!);
    expect(push).toHaveBeenCalledWith('/reminders/r1');
    expect(assign).not.toHaveBeenCalled();
  });

  it('an announcement row goes through the router and its title is a real link', async () => {
    announcementsList.mockResolvedValue({
      announcements: [
        {
          id: 'a1',
          title: 'Launch day',
          status: 'draft',
          createdAt: '2026-12-01T10:00:00Z',
          sendAt: null,
          channelCount: 0,
        },
      ],
      nextCursor: null,
      total: 1,
    });
    render(<AnnouncementsPage />);
    const title = await screen.findByText('Launch day');
    expect(title.closest('a')?.getAttribute('href')).toBe('/announcements/a1');
    fireEvent.click(title.closest('tr')!);
    expect(push).toHaveBeenCalledWith('/announcements/a1');
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('the guard does not repeat its calls inside the app', () => {
  it('asks once for the session, the set-up state and the profile across page changes', async () => {
    me.mockResolvedValue({ spaceChosen: true });
    const { rerender } = render(<AuthGuard>content</AuthGuard>);
    await screen.findByText('content');
    for (const next of ['/reminders', '/announcements', '/channels']) {
      pathname = next;
      rerender(<AuthGuard>content</AuthGuard>);
    }
    expect(session).toHaveBeenCalledTimes(1);
    expect(me).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText('content')).toBeTruthy();
  });

  it('does not repeat the calls after the profile read fails', async () => {
    me.mockRejectedValue(new Error('offline'));
    const { rerender } = render(<AuthGuard>content</AuthGuard>);
    await screen.findByText('content');
    pathname = '/reminders';
    rerender(<AuthGuard>content</AuthGuard>);
    expect(session).toHaveBeenCalledTimes(1);
    expect(me).toHaveBeenCalledTimes(1);
  });

  it('keeps checking after a redirect, so choosing a Space lets the person in', async () => {
    me.mockResolvedValueOnce({ spaceChosen: false }).mockResolvedValue({ spaceChosen: true });
    const { rerender } = render(<AuthGuard>content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/choose-space'));
    pathname = '/dashboard-after-choice';
    rerender(<AuthGuard>content</AuthGuard>);
    expect(await screen.findByText('content')).toBeTruthy();
    expect(me).toHaveBeenCalledTimes(2);
  });

  it('keeps checking while the organisation set-up is not finished', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ orgSetupComplete: false }) }),
    );
    me.mockResolvedValue({ spaceChosen: true });
    pathname = '/setup';
    const { rerender } = render(<AuthGuard>content</AuthGuard>);
    await screen.findByText('content');
    pathname = '/dashboard';
    rerender(<AuthGuard>content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/setup'));
  });
});
