import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

let ctx: { activeSpaceId: string | null; showSpaces: boolean };

vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));

import { AnalyticsScopeProvider, useAnalyticsScope, useAnalyticsScopeChoice } from '../app/(app)/analytics/scope';

function Probe() {
  const { ready, spaceId } = useAnalyticsScope();
  const { setAllSpaces } = useAnalyticsScopeChoice();
  return (
    <div>
      <p data-testid="scope">{`${ready}:${spaceId ?? 'all'}`}</p>
      <button onClick={() => setAllSpaces(true)}>all</button>
    </div>
  );
}

const show = () =>
  render(
    <AnalyticsScopeProvider>
      <Probe />
    </AnalyticsScopeProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  ctx = { activeSpaceId: 's1', showSpaces: true };
});

describe('analytics scope', () => {
  it('asks for the active Space by default', () => {
    show();
    expect(screen.getByTestId('scope').textContent).toBe('true:s1');
  });

  it('waits until a Space is active', () => {
    ctx = { activeSpaceId: null, showSpaces: true };
    show();
    expect(screen.getByTestId('scope').textContent).toBe('false:all');
  });

  it('ignores a stored All my Spaces choice when the person has only one Space', () => {
    localStorage.setItem('channelops_analytics_all_spaces', '1');
    ctx = { activeSpaceId: 's1', showSpaces: false };
    show();
    expect(screen.getByTestId('scope').textContent).toBe('true:s1');
  });

  it('asks for no Space when All my Spaces is chosen', () => {
    show();
    fireEvent.click(screen.getByText('all'));
    expect(screen.getByTestId('scope').textContent).toBe('true:all');
  });
});
