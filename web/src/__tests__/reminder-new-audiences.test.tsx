import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  search: '',
  push: vi.fn(),
  create: vi.fn(),
  recipients: vi.fn(),
  get: vi.fn(),
  summary: vi.fn(),
  pick: vi.fn(),
  recent: vi.fn(),
  onePerAudience: vi.fn(),
  spacesList: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(h.search),
}));
vi.mock('../lib/api', () => ({
  reminders: { create: h.create },
  announcements: { recipients: h.recipients, get: h.get },
  channels: { summary: h.summary, pick: h.pick, recent: h.recent, onePerAudience: h.onePerAudience },
  spaces: { list: h.spacesList },
}));

import NewReminderPage from '../app/(app)/reminders/new/page';

const alpha = {
  id: 'c1',
  name: 'alpha',
  platform: 'slack',
  env: 'live',
  externalId: 'x',
  audiences: [{ id: 'v', name: 'Validators' }],
};
const beta = {
  id: 'c2',
  name: 'beta',
  platform: 'slack',
  env: 'live',
  externalId: 'y',
  audiences: [{ id: 'e', name: 'Exchanges' }],
};

beforeEach(() => {
  Object.values(h).forEach(
    (f) => typeof f === 'function' && 'mockReset' in f && (f as ReturnType<typeof vi.fn>).mockReset(),
  );
  h.search = '';
  h.spacesList.mockResolvedValue({ spaces: [{ id: 's1', name: 'Default' }] });
  h.summary.mockResolvedValue({
    total: 2,
    platforms: ['slack'],
    audiences: [
      { id: 'v', name: 'Validators', channelCount: 1 },
      { id: 'e', name: 'Exchanges', channelCount: 1 },
    ],
  });
  h.pick.mockResolvedValue({ channels: [], total: 0, nextCursor: null });
  h.recent.mockResolvedValue({ channels: [] });
  h.create.mockResolvedValue({ reminder: { id: 'r1' } });
});
afterEach(cleanup);

async function fillAndSubmit() {
  fireEvent.change(await screen.findByPlaceholderText(/Action required/i), { target: { value: 'Confirm' } });
  fireEvent.change(screen.getByPlaceholderText(/Please confirm you have/i), { target: { value: 'Please confirm' } });
}

describe('new reminder page', () => {
  it('without an announcement, sends the chosen audiences', async () => {
    render(<NewReminderPage />);
    await fillAndSubmit();
    fireEvent.click(await screen.findByRole('radio', { name: 'Audiences' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Validators (1 channel)' }));
    fireEvent.click(screen.getByRole('button', { name: /create reminder/i }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    const body = h.create.mock.calls[0]![0];
    expect(body.audienceIds).toEqual(['v']);
    expect(body.announcementId).toBeUndefined();
  });

  it('from an announcement, offers only the channels that got it and sends the announcement', async () => {
    h.search = 'announcementId=a1';
    h.get.mockResolvedValue({ announcement: { id: 'a1', spaceId: 's1', title: 'First' } });
    h.recipients.mockResolvedValue({
      mode: 'all',
      audienceIds: [],
      channelIds: [],
      count: 1,
      channels: [{ id: 'c1', name: 'alpha', platform: 'slack', workspaceName: null, audiences: alpha.audiences }],
    });
    render(<NewReminderPage />);
    await fillAndSubmit();
    fireEvent.click(await screen.findByRole('radio', { name: 'Specific channels' }));
    expect(screen.queryByRole('checkbox', { name: 'beta' })).toBeNull();
    fireEvent.click((await screen.findAllByRole('checkbox', { name: 'alpha' }))[0]!);
    fireEvent.click(screen.getByRole('button', { name: /create reminder/i }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    const body = h.create.mock.calls[0]![0];
    expect(body.announcementId).toBe('a1');
    expect(body.channelIds).toEqual(['c1']);
  });

  it('from an announcement in the second Space, keeps that Space even when the Spaces list loads last', async () => {
    h.search = 'announcementId=a1';
    h.spacesList.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                spaces: [
                  { id: 's1', name: 'One' },
                  { id: 's2', name: 'Two' },
                ],
              }),
            30,
          ),
        ),
    );
    h.get.mockResolvedValue({ announcement: { id: 'a1', spaceId: 's2', title: 'First' } });
    h.recipients.mockResolvedValue({ mode: 'all', audienceIds: [], channelIds: [], count: 1, channels: [alpha] });
    render(<NewReminderPage />);
    await fillAndSubmit();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'alpha' }));
    await new Promise((r) => setTimeout(r, 60));
    expect(screen.queryByText('Space')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /create reminder/i }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0]![0].spaceId).toBe('s2');
  });
});
