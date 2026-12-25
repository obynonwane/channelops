import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const flags = { canRun: false };

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  stats: {
    dashboard: vi.fn().mockResolvedValue({ announcementsSent: 3, channelsConnected: 2, activeReminders: 0 }),
  },
  partners: { list: vi.fn().mockResolvedValue({ partners: [], total: 0 }) },
  auth: { session: vi.fn().mockResolvedValue({ user: { name: 'Ada Lovelace' } }) },
  channels: {
    healthSummary: vi.fn().mockResolvedValue({ platforms: [] }),
    list: vi.fn().mockResolvedValue({ channels: [] }),
  },
  announcements: {
    list: vi.fn().mockResolvedValue({
      announcements: [
        {
          id: 'a1',
          title: 'Update',
          source: '',
          status: 'sent',
          spaceId: 'space-1',
          createdAt: '2026-12-01T10:00:00Z',
          sendAt: null,
          deliveredCount: 1,
          targetedCount: 1,
          confirmedCount: 0,
        },
      ],
      nextCursor: null,
      total: 1,
    }),
  },
}));
vi.mock('../lib/use-can-run-space', () => ({ useCanRunActiveSpace: () => flags.canRun }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { id: 'space-1', name: 'Default' }, joinedSpaces: [] }),
}));
vi.mock('../components/NeedsYou', () => ({ default: () => null }));
vi.mock('../components/DiscoveryBanner', () => ({
  DiscoveryBanner: ({ ctaLabel }: { ctaLabel: string }) => <a href="/reminders/new">{ctaLabel}</a>,
}));

import DashboardPage from '../app/(app)/dashboard/page';
import AnnouncementsPage from '../app/(app)/announcements/page';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({}) }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('reminder entry points', () => {
  it('are hidden on the dashboard and the announcements page for someone who cannot run the Space', async () => {
    flags.canRun = false;
    render(<DashboardPage />);
    expect(await screen.findByText('Quick actions')).toBeTruthy();
    expect(screen.getByText('New announcement')).toBeTruthy();
    expect(screen.queryByText('Schedule a reminder')).toBeNull();
    cleanup();
    render(<AnnouncementsPage />);
    expect(await screen.findByText('Update')).toBeTruthy();
    expect(screen.queryByText('Create a reminder')).toBeNull();
  });

  it('are shown to someone who can run the Space', async () => {
    flags.canRun = true;
    render(<DashboardPage />);
    expect(await screen.findByText('Schedule a reminder')).toBeTruthy();
    cleanup();
    render(<AnnouncementsPage />);
    expect(await screen.findByText('Create a reminder')).toBeTruthy();
  });
});
