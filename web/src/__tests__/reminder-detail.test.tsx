import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ push: vi.fn(), get: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useParams: () => ({ id: 'r1' }),
}));
vi.mock('../lib/api', () => ({
  reminders: { get: h.get, pause: vi.fn(), resume: vi.fn(), end: vi.fn() },
}));

import ReminderDetailPage from '../app/(app)/reminders/[id]/page';

function reminder(status: 'active' | 'paused' | 'ended') {
  return {
    reminder: {
      id: 'r1',
      spaceId: 's1',
      title: 'Confirm receipt',
      message: 'Please confirm',
      status,
      intervalHours: 1,
      deadlineAt: '2027-01-10T12:00:00.000Z',
      maxSends: 3,
      timeZone: 'Europe/Helsinki',
      attachmentUrls: [],
      announcementId: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    targets: [],
  };
}

beforeEach(() => h.get.mockReset());
afterEach(cleanup);

describe('reminder page', () => {
  it('explains the cadence in plain words with the time zone, and Edit opens the edit screen', async () => {
    h.get.mockResolvedValue(reminder('active'));
    render(<ReminderDetailPage />);
    expect(
      await screen.findByText(/Reminds every 1 hour · stops after 3 reminders per person · Deadline/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(h.push).toHaveBeenCalledWith('/reminders/r1/edit');
  });

  it('offers no Edit or End on an ended reminder', async () => {
    h.get.mockResolvedValue(reminder('ended'));
    render(<ReminderDetailPage />);
    await screen.findByText('Confirm receipt');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'End' })).toBeNull();
  });
});
