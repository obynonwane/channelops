import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const { connectMattermost, connectRocketchat } = vi.hoisted(() => ({
  connectMattermost: vi.fn(),
  connectRocketchat: vi.fn(),
}));
vi.mock('../components/AddingToSpace', () => ({ default: () => null }));
vi.mock('../lib/api', () => ({
  connectors: { mattermost: { connect: connectMattermost }, rocketchat: { connect: connectRocketchat } },
  audiences: { list: () => Promise.resolve({ audiences: [] }) },
}));

import {
  NewSecretButton,
  NewSecretModal,
  SelfHostedChatModal,
} from '../app/(app)/settings/integrations/self-hosted-chat-modal';

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pickAudience = () => {
  fill('Audience', 'Partners');
  fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
};

beforeEach(() => {
  vi.clearAllMocks();
  connectMattermost.mockResolvedValue({
    connectionId: 'c1',
    webhookSecret: 'secret-mm-123',
    webhookCallbackUrl: 'https://api.acme.test/webhooks/mattermost',
  });
  connectRocketchat.mockResolvedValue({ connectionId: 'c2', webhookSecret: 'secret-rc-456' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SelfHostedChatModal', () => {
  it('sends the fields the Mattermost route expects, then shows the secret once with the setup steps', async () => {
    const onConnected = vi.fn();
    render(<SelfHostedChatModal platform="mattermost" onClose={vi.fn()} onConnected={onConnected} />);
    expect(screen.queryByText('secret-mm-123')).toBeNull();
    fill('Server address', ' https://chat.acme.com ');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('secret-mm-123')).toBeTruthy();
    expect(screen.getByText('https://api.acme.test/webhooks/mattermost')).toBeTruthy();
    expect(connectMattermost).toHaveBeenCalledWith({
      serverUrl: 'https://chat.acme.com',
      botToken: 'tok',
      channelId: 'abc123',
      channelName: 'partners',
      env: 'live',
      audiences: ['Partners'],
    });
    expect(screen.getByText(/Outgoing Webhooks/)).toBeTruthy();
    expect(onConnected).not.toHaveBeenCalled();
  });

  it('connects Mattermost as a test channel with no audience', async () => {
    render(<SelfHostedChatModal platform="mattermost" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'https://chat.acme.com');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    fireEvent.click(screen.getByLabelText(/^Test/));
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await screen.findByText('secret-mm-123');
    expect(connectMattermost).toHaveBeenCalledWith(expect.objectContaining({ env: 'test', audiences: [] }));
  });

  it('asks for the user ID too on Rocket.Chat', async () => {
    render(<SelfHostedChatModal platform="rocketchat" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'https://rc.acme.com');
    fill('Bot token', 'tok');
    fill('Bot user ID', 'u1');
    fill('Room ID', 'r1');
    fill('Channel name', 'general');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('secret-rc-456')).toBeTruthy();
    expect(connectRocketchat).toHaveBeenCalledWith({
      serverUrl: 'https://rc.acme.com',
      botToken: 'tok',
      userId: 'u1',
      channelId: 'r1',
      channelName: 'general',
      env: 'live',
      audiences: ['Partners'],
    });
  });

  it('copies the secret, and refreshes the page only when the person is done', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const onConnected = vi.fn();
    const onClose = vi.fn();
    render(<SelfHostedChatModal platform="mattermost" onClose={onClose} onConnected={onConnected} />);
    fill('Server address', 'https://chat.acme.com');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy secret' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('secret-mm-123'));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConnected).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the reason and keeps the form when the connection fails', async () => {
    connectMattermost.mockRejectedValue(new Error('Could not reach that server'));
    render(<SelfHostedChatModal platform="mattermost" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'https://chat.acme.com');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Could not reach that server')).toBeTruthy();
    expect((screen.getByLabelText('Bot token') as HTMLInputElement).value).toBe('tok');
  });

  it('asks for an address that starts with https:// before sending anything', async () => {
    render(<SelfHostedChatModal platform="mattermost" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'chat.acme.com');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText(/must start with https/)).toBeTruthy();
    expect(connectMattermost).not.toHaveBeenCalled();
  });

  it('tells the person when the secret could not be copied', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    render(<SelfHostedChatModal platform="mattermost" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'https://chat.acme.com');
    fill('Bot token', 'tok');
    fill('Channel ID', 'abc123');
    fill('Channel name', 'partners');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy secret' }));
    expect(await screen.findByText(/could not copy it/)).toBeTruthy();
  });
});

describe('callback address fallback', () => {
  it('uses the web app setting when an older api does not send the address', async () => {
    render(<SelfHostedChatModal platform="rocketchat" onClose={vi.fn()} onConnected={vi.fn()} />);
    fill('Server address', 'https://chat.acme.com');
    fill('Bot token', 'tok');
    fill('Bot user ID', 'u1');
    fill('Room ID', 'r1');
    fill('Channel name', 'general');
    pickAudience();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('secret-rc-456')).toBeTruthy();
    expect(
      screen.getByText(`${process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001'}/webhooks/rocketchat`),
    ).toBeTruthy();
  });
});

describe('NewSecretModal', () => {
  it('shows the new secret with the setup steps and says the old one stops working', () => {
    const onClose = vi.fn();
    render(<NewSecretModal platform="rocketchat" secret="secret-new-789" onClose={onClose} />);
    expect(screen.getByText('secret-new-789')).toBeTruthy();
    expect(screen.getByText(/old one no longer works/)).toBeTruthy();
    expect(screen.getByText(/Replace the token in it/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('NewSecretButton', () => {
  it('asks before replacing the secret, and does nothing on Cancel', () => {
    const onClick = vi.fn();
    render(<NewSecretButton revoked={false} busy={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is not shown for a revoked connection', () => {
    render(<NewSecretButton revoked busy={false} onClick={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
