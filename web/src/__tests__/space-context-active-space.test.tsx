import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, screen, act } from '@testing-library/react';

vi.mock('../lib/api', () => ({
  spaces: {
    list: vi.fn(async () => ({
      spaces: [
        { id: 'space-default', name: 'Default' },
        { id: 'space-two', name: 'Two' },
      ],
      activeSpaceCount: 2,
    })),
  },
}));

import { spaces as spacesApi } from '../lib/api';
import { SpaceProvider, useSpace } from '../contexts/SpaceContext';
import { activeSpaceId, inActiveSpace } from '../lib/recent-spaces';

function Shows() {
  const { activeSpace, spacesLoaded } = useSpace();
  return <p>{spacesLoaded ? (activeSpace?.name ?? 'none') : 'loading'}</p>;
}

describe('the active Space', () => {
  beforeEach(() => localStorage.clear());

  it('is remembered when the person never chose one, so forms send the Space the screen shows', async () => {
    render(
      <SpaceProvider>
        <Shows />
      </SpaceProvider>,
    );
    await waitFor(() => expect(screen.getByText('Default')).toBeTruthy());
    expect(activeSpaceId()).toBe('space-default');
    expect(inActiveSpace({ name: 'x' })).toEqual({ name: 'x', spaceId: 'space-default' });
  });

  it('replaces a remembered Space the person no longer belongs to', async () => {
    localStorage.setItem('channelops_active_space', 'gone');
    render(
      <SpaceProvider>
        <Shows />
      </SpaceProvider>,
    );
    await waitFor(() => expect(screen.getByText('Default')).toBeTruthy());
    expect(activeSpaceId()).toBe('space-default');
  });

  it('does not send a remembered Space when the very first list of Spaces cannot be loaded, because nobody checked it', async () => {
    localStorage.setItem('channelops_active_space', 'space-two');
    vi.mocked(spacesApi.list).mockRejectedValueOnce(new Error('network'));
    render(
      <SpaceProvider>
        <Shows />
      </SpaceProvider>,
    );
    await waitFor(() => expect(screen.getByText('none')).toBeTruthy());
    expect(activeSpaceId()).toBeUndefined();
    expect(inActiveSpace({ name: 'x' })).toEqual({ name: 'x' });
  });

  it('keeps the Space it checked when a later refresh fails, so the screen and the forms agree', async () => {
    localStorage.setItem('channelops_active_space', 'space-two');
    let refresh = async () => {};
    function Grab() {
      refresh = useSpace().refresh;
      return <Shows />;
    }
    render(
      <SpaceProvider>
        <Grab />
      </SpaceProvider>,
    );
    await waitFor(() => expect(screen.getByText('Two')).toBeTruthy());
    vi.mocked(spacesApi.list).mockRejectedValueOnce(new Error('network'));
    await act(async () => {
      await refresh();
    });
    expect(screen.getByText('Two')).toBeTruthy();
    expect(activeSpaceId()).toBe('space-two');
  });

  it('uses the remembered Space again once a list has loaded after a failure', async () => {
    localStorage.setItem('channelops_active_space', 'space-two');
    let refresh = async () => {};
    function Grab() {
      refresh = useSpace().refresh;
      return <Shows />;
    }
    vi.mocked(spacesApi.list).mockRejectedValueOnce(new Error('network'));
    render(
      <SpaceProvider>
        <Grab />
      </SpaceProvider>,
    );
    await waitFor(() => expect(screen.getByText('none')).toBeTruthy());
    expect(activeSpaceId()).toBeUndefined();
    await act(async () => {
      await refresh();
    });
    await waitFor(() => expect(screen.getByText('Two')).toBeTruthy());
    expect(activeSpaceId()).toBe('space-two');
  });
});
