import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const update = vi.fn();
vi.mock('../lib/api', () => ({ channels: { update: (...a: unknown[]) => update(...a) } }));
vi.mock('../components/AudiencePicker', () => ({
  default: ({ onChange }: { onChange: (n: string[]) => void }) => (
    <button onClick={() => onChange(['RPC'])}>pick RPC</button>
  ),
}));

import { ChannelEnvControl } from '../components/ChannelEnvControl';

beforeEach(() => {
  vi.clearAllMocks();
  update.mockResolvedValue({ channel: {} });
});

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /channel\. Change/ }));

describe('making a test channel live', () => {
  it('switches at once when the channel already has an audience', async () => {
    const onChanged = vi.fn();
    render(<ChannelEnvControl channelId="c1" env="test" canChange hasAudience onChanged={onChanged} />);
    openMenu();
    fireEvent.click(screen.getByText('Make this a live channel'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith('c1', { env: 'live' });
  });

  it('asks for an audience first when the channel has none, and sends it with the switch', async () => {
    const onChanged = vi.fn();
    render(<ChannelEnvControl channelId="c1" env="test" canChange hasAudience={false} onChanged={onChanged} />);
    openMenu();
    fireEvent.click(screen.getByText('Make this a live channel'));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByText('Pick an audience before making this channel live.')).toBeTruthy();
    expect((screen.getByText('Make it live') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('pick RPC'));
    fireEvent.click(screen.getByText('Make it live'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith('c1', { env: 'live', audiences: ['RPC'] });
  });

  it('keeps making a live channel a test channel as it was, with no audience asked', async () => {
    render(<ChannelEnvControl channelId="c1" env="live" canChange hasAudience onChanged={vi.fn()} />);
    openMenu();
    fireEvent.click(screen.getByText('Make this a test channel'));
    fireEvent.click(screen.getByText('Yes, make it a test channel'));
    await waitFor(() => expect(update).toHaveBeenCalledWith('c1', { env: 'test' }));
  });
});

describe('the menu keeps its earlier behaviour', () => {
  it('shows the refusal in plain words and leaves the menu open', async () => {
    update.mockRejectedValue(new Error('You do not have access to change this channel.'));
    const onChanged = vi.fn();
    render(<ChannelEnvControl channelId="c1" env="live" canChange onChanged={onChanged} />);
    openMenu();
    fireEvent.click(screen.getByText('Make this a test channel'));
    fireEvent.click(screen.getByText('Yes, make it a test channel'));
    await screen.findByText('You do not have access to change this channel.');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('says what a test channel stops, and does nothing until confirmed', () => {
    render(<ChannelEnvControl channelId="c1" env="live" canChange onChanged={vi.fn()} />);
    openMenu();
    fireEvent.click(screen.getByText('Make this a test channel'));
    expect(screen.getByText(/will no longer reach this channel/)).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('closes on Escape and forgets an old error', async () => {
    update.mockRejectedValue(new Error('You do not have access to change this channel.'));
    render(<ChannelEnvControl channelId="c1" env="test" canChange hasAudience onChanged={vi.fn()} />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem'));
    await screen.findByText('You do not have access to change this channel.');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    openMenu();
    expect(screen.queryByText('You do not have access to change this channel.')).toBeNull();
  });

  it('shows only the plain label to people who cannot change it', () => {
    render(<ChannelEnvControl channelId="c1" env="live" canChange={false} onChanged={vi.fn()} />);
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('stays open on scroll while it asks for an audience, and closes on scroll otherwise', () => {
    const { unmount } = render(
      <ChannelEnvControl channelId="c1" env="test" canChange hasAudience={false} onChanged={vi.fn()} />,
    );
    openMenu();
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).not.toBeNull();
    unmount();
    render(<ChannelEnvControl channelId="c1" env="live" canChange onChanged={vi.fn()} />);
    openMenu();
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
