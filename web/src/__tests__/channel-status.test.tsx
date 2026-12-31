import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChannelStatus from '../components/ChannelStatus';
import { isUnhealthy, timeSince } from '../lib/channel-health';

const NOW = new Date('2026-12-08T12:00:00Z');

describe('timeSince', () => {
  it('says how long ago in plain words', () => {
    expect(timeSince('2026-12-08T11:59:30Z', NOW)).toBe('just now');
    expect(timeSince('2026-12-08T11:15:00Z', NOW)).toBe('45 minutes ago');
    expect(timeSince('2026-12-08T10:00:00Z', NOW)).toBe('2 hours ago');
    expect(timeSince('2026-12-07T12:00:00Z', NOW)).toBe('1 day ago');
    expect(timeSince('2026-12-01T12:00:00Z', NOW)).toBe('7 days ago');
  });
});

describe('isUnhealthy', () => {
  it('is true for a disconnected channel and for the older failing states', () => {
    expect(isUnhealthy({ healthStatus: 'disconnected' })).toBe(true);
    expect(isUnhealthy({ status: 'circuit_open' })).toBe(true);
  });
  it('is false for a connected channel and for one nobody has checked', () => {
    expect(isUnhealthy({ healthStatus: 'connected' })).toBe(false);
    expect(isUnhealthy({})).toBe(false);
  });
});

describe('ChannelStatus', () => {
  it('shows Connected for a working channel', () => {
    render(<ChannelStatus healthStatus="connected" />);
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.queryByText('Reconnect')).toBeNull();
  });

  it('shows Disconnected with how long ago, and a way to reconnect', () => {
    render(<ChannelStatus healthStatus="disconnected" disconnectedAt="2026-12-08T10:00:00Z" now={NOW} />);
    expect(screen.getByText('Disconnected 2 hours ago')).toBeTruthy();
    const link = screen.getByText('Reconnect').closest('a');
    expect(link?.getAttribute('href')).toBe('/settings/integrations');
  });

  it('shows Disconnected without a time when the time is not known', () => {
    render(<ChannelStatus healthStatus="disconnected" disconnectedAt={null} />);
    expect(screen.getByText('Disconnected')).toBeTruthy();
  });

  it('treats a channel with no health as Connected', () => {
    render(<ChannelStatus />);
    expect(screen.getByText('Connected')).toBeTruthy();
  });

  it('shows Checking, not Connected, while a channel is still being checked', () => {
    render(<ChannelStatus healthStatus="pending" />);
    expect(screen.getByText('Checking')).toBeTruthy();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('draws Reconnect as a button, so it does not read as part of the red status text', () => {
    render(<ChannelStatus healthStatus="disconnected" />);
    expect(screen.getByText('Reconnect').closest('a')).toHaveClass('btn', 'btn-secondary');
  });

  it('can hide the Reconnect link on the page it points to', () => {
    render(<ChannelStatus healthStatus="disconnected" showReconnect={false} />);
    expect(screen.queryByText('Reconnect')).toBeNull();
  });
});
