import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PartnerChannels from '../components/PartnerChannels';

const ch = (over: Record<string, unknown>) => ({ id: 'c', name: 'ops', platform: 'slack', env: 'live', ...over });

describe('PartnerChannels', () => {
  it('lists each channel with its platform and whether it is connected', () => {
    render(
      <PartnerChannels
        channels={[
          ch({ id: '1', name: '#northwind-ops', healthStatus: 'connected' }),
          ch({
            id: '2',
            name: 'Northwind Dispatch',
            platform: 'telegram',
            healthStatus: 'disconnected',
            disconnectedAt: '2026-12-01T10:00:00Z',
          }),
        ]}
      />,
    );
    expect(screen.getByText('#northwind-ops')).toBeTruthy();
    expect(screen.getByText('Slack')).toBeTruthy();
    expect(screen.getByText('Telegram')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText(/^Disconnected/)).toBeTruthy();
    expect(screen.getByText('Reconnect')).toBeTruthy();
  });

  it('says so when the partner has no channels', () => {
    render(<PartnerChannels channels={[]} />);
    expect(
      screen.getByText('No channels linked yet. Link a channel to see who you have messaged and how often.'),
    ).toBeTruthy();
  });
});
