import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ConnectionChannels from '../components/ConnectionChannels';

const ch = (over: Record<string, unknown>) => ({ id: 'c', name: 'ops', env: 'live', ...over });

describe('ConnectionChannels', () => {
  it('lists each channel with whether it is connected', () => {
    render(
      <ConnectionChannels
        channels={[
          ch({ id: '1', name: '#northwind-ops', healthStatus: 'connected' }),
          ch({ id: '2', name: '#dispatch', healthStatus: 'disconnected', disconnectedAt: '2026-12-01T10:00:00Z' }),
        ]}
        emptyHint="No channels yet. Use Sync channels."
      />,
    );
    expect(screen.getByText('#northwind-ops')).toBeTruthy();
    expect(screen.getByText('#dispatch')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText(/^Disconnected/)).toBeTruthy();
  });

  it('says what to do when there are no channels yet', () => {
    render(<ConnectionChannels channels={[]} emptyHint="No channels yet. Use Sync channels." />);
    expect(screen.getByText('No channels yet. Use Sync channels.')).toBeTruthy();
  });

  it('does not offer a Reconnect link that leads back to the same page', () => {
    render(
      <ConnectionChannels
        channels={[ch({ name: '#dispatch', healthStatus: 'disconnected', disconnectedAt: '2026-12-01T10:00:00Z' })]}
        emptyHint="x"
      />,
    );
    expect(screen.queryByText('Reconnect')).toBeNull();
  });
});
