import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ children }: { children: unknown }) => <a>{children as never}</a> }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams('session=s1'),
}));
vi.mock('@/components/ChannelEnvAndAudience', () => ({
  default: () => null,
  audienceReady: () => true,
  envAndAudiences: (env: string, audiences: string[]) => ({ env, audiences }),
}));

import TeamsPickPage from '../app/(app)/channels/teams/pick/page';
import GoogleChatPickPage from '../app/(app)/channels/google-chat/pick/page';
import { ACTIVE_SPACE_KEY, setAddingSpace, setActiveSpaceChecked } from '../lib/recent-spaces';

const fetchMock = vi.fn();
const connectBody = () => {
  const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith('/oauth/connect'));
  return JSON.parse((call?.[1] as { body: string }).body) as { spaceId?: string };
};

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.includes('teams-list')) return { teams: [{ id: 't1', name: 'Team One' }] };
      if (url.includes('channels-list')) return { channels: [{ id: 'c1', name: 'General' }] };
      if (url.includes('/spaces?')) return { spaces: [{ name: 'spaces/1', displayName: 'Ops room' }] };
      return { ok: true };
    },
  }));
  vi.stubGlobal('fetch', fetchMock);
  setActiveSpaceChecked(true);
  localStorage.setItem(ACTIVE_SPACE_KEY, 'a');
  setAddingSpace('b');
});
afterEach(() => {
  setAddingSpace(undefined);
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('connecting from a pick page', () => {
  it('Teams sends the Space chosen in the form', async () => {
    render(<TeamsPickPage />);
    fireEvent.click(await screen.findByText('Team One'));
    fireEvent.click(await screen.findByText('# General'));
    fireEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    await waitFor(() => expect(connectBody().spaceId).toBe('b'));
  });

  it('Google Chat sends the Space chosen in the form', async () => {
    render(<GoogleChatPickPage />);
    fireEvent.click(await screen.findByText('Ops room'));
    fireEvent.click(screen.getByRole('button', { name: 'Connect space' }));
    await waitFor(() => expect(connectBody().spaceId).toBe('b'));
  });
});
