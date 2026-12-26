import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, screen } from '@testing-library/react';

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
});
