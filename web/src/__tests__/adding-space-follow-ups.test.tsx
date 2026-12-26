import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';

const ctx = { spacesLoaded: true, activeSpaceId: 'a' as string | null, activeSpace: { id: 'a', name: 'Default' } };
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));
const allAudiences = vi.fn(async () => [{ name: 'North' }]);
vi.mock('../lib/all-audiences', () => ({ allAudiences: () => allAudiences() }));

import AudiencePicker from '../components/AudiencePicker';
import { connectors } from '../lib/api';
import { setAddingSpace, setActiveSpaceChecked } from '../lib/recent-spaces';

beforeEach(() => {
  allAudiences.mockClear();
  setActiveSpaceChecked(true);
  localStorage.setItem('channelops_active_space', 'a');
});
afterEach(() => {
  act(() => setAddingSpace(undefined));
  vi.unstubAllGlobals();
});

describe('the Space chosen in an add form', () => {
  it('reloads the audience suggestions for that Space', async () => {
    render(<AudiencePicker value={[]} onChange={() => undefined} />);
    await waitFor(() => expect(allAudiences).toHaveBeenCalledTimes(1));
    act(() => setAddingSpace('b'));
    await waitFor(() => expect(allAudiences).toHaveBeenCalledTimes(2));
  });

  it('is the Space the Telegram invite is made for', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    setAddingSpace('b');
    await connectors.telegram.invite('a', [], 'live');
    const call = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(call[1].body).spaceId).toBe('b');
  });
});
