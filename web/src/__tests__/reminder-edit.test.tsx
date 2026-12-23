import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  summary: vi.fn(),
  pick: vi.fn(),
  recent: vi.fn(),
  onePerAudience: vi.fn(),
  spacesList: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(''),
  useParams: () => ({ id: 'r1' }),
}));
vi.mock('../lib/api', () => ({
  reminders: { get: h.get, update: h.update, create: h.create },
  announcements: { recipients: vi.fn(), get: vi.fn() },
  channels: { summary: h.summary, pick: h.pick, recent: h.recent, onePerAudience: h.onePerAudience },
  spaces: { list: h.spacesList },
}));

import EditReminderPage from '../app/(app)/reminders/[id]/edit/page';

const channel = { id: 'c1', name: 'alpha', platform: 'slack', env: 'live', externalId: 'x', audiences: [] };

function reminder(status: 'active' | 'paused' | 'ended') {
  return {
    reminder: {
      id: 'r1',
      spaceId: 's1',
      title: 'Confirm receipt',
      message: 'Please confirm',
      status,
      intervalHours: 12,
      deadlineAt: null,
      maxSends: 5,
      timeZone: 'Europe/Helsinki',
      attachmentUrls: [],
      announcementId: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    targets: [{ id: 't1', reminderId: 'r1', channelId: 'c1', status: 'pending', sendCount: 1, channel }],
  };
}

beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  h.spacesList.mockResolvedValue({ spaces: [{ id: 's1', name: 'Default' }] });
  h.summary.mockResolvedValue({ total: 1, platforms: ['slack'], audiences: [] });
  h.pick.mockResolvedValue({ channels: [channel], total: 1, nextCursor: null });
  h.recent.mockResolvedValue({ channels: [] });
  h.update.mockResolvedValue({ reminder: { id: 'r1' } });
});
afterEach(cleanup);

describe('edit reminder page', () => {
  it('starts from the saved values and a title-only edit sends only the title', async () => {
    h.get.mockResolvedValue(reminder('active'));
    render(<EditReminderPage />);
    const title = await screen.findByDisplayValue('Confirm receipt');
    expect(screen.getByDisplayValue('Please confirm')).toBeTruthy();
    fireEvent.change(title, { target: { value: 'Confirm again' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    const [id, body] = h.update.mock.calls[0]!;
    expect(id).toBe('r1');
    expect(body).toEqual({ title: 'Confirm again' });
    expect(h.create).not.toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith('/reminders/r1');
  });

  it('sends the recipients and limits only when they changed', async () => {
    h.get.mockResolvedValue(reminder('active'));
    render(<EditReminderPage />);
    await screen.findByDisplayValue('Confirm receipt');
    h.pick.mockResolvedValue({
      channels: [channel, { ...channel, id: 'c2', name: 'beta' }],
      total: 2,
      nextCursor: null,
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'beta' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'alpha' }));
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0]![1]).toEqual({ maxSends: 8, channelIds: ['c2'], audienceIds: [] });
  });

  it('says an ended reminder cannot be changed and offers no form', async () => {
    h.get.mockResolvedValue(reminder('ended'));
    render(<EditReminderPage />);
    expect(await screen.findByText('This reminder has ended and cannot be changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull();
  });

  it('says so when the reminder is not found', async () => {
    h.get.mockRejectedValue(new Error('nope'));
    render(<EditReminderPage />);
    expect(await screen.findByText('We could not find that reminder.')).toBeTruthy();
  });
});
