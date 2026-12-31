import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const check = vi.fn();
const connect = vi.fn();
vi.mock('../lib/api', () => ({
  connectors: {
    discord: { ownBot: { check: (...a: unknown[]) => check(...a), connect: (...a: unknown[]) => connect(...a) } },
  },
}));

import DiscordOwnBotModal from '../components/DiscordOwnBotModal';

const TOKEN = 'x'.repeat(30);
const FOUND = {
  bot: { id: 'b1', name: 'Acme Updates' },
  servers: [
    { id: 'g1', name: 'Friends' },
    { id: 'g2', name: 'Work' },
  ],
  installUrl: 'https://discord.com/api/oauth2/authorize?client_id=b1',
  messageContentIntent: true,
};

function setup() {
  const onConnected = vi.fn();
  const onClose = vi.fn();
  render(<DiscordOwnBotModal onConnected={onConnected} onClose={onClose} />);
  return { onConnected, onClose };
}
const paste = () => fireEvent.change(screen.getByLabelText('Bot token'), { target: { value: TOKEN } });

beforeEach(() => {
  check.mockReset();
  connect.mockReset();
  check.mockResolvedValue(FOUND);
  connect.mockResolvedValue({ connectionId: 'c9' });
});

describe('DiscordOwnBotModal', () => {
  it('shows the portal steps and cannot check until a token is pasted', () => {
    setup();
    expect(screen.getByText(/New Application/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check bot' })).toBeDisabled();
    paste();
    expect(screen.getByRole('button', { name: 'Check bot' })).not.toBeDisabled();
  });

  it('shows the bot name and servers after Check bot, then connects the chosen server', async () => {
    const { onConnected } = setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    expect(await screen.findByText('Acme Updates')).toBeInTheDocument();
    expect(check).toHaveBeenCalledWith(TOKEN);
    fireEvent.change(screen.getByLabelText('Server'), { target: { value: 'g2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect server' }));
    await waitFor(() => expect(onConnected).toHaveBeenCalledWith('c9'));
    expect(connect).toHaveBeenCalledWith(TOKEN, 'g2');
  });

  it('says plainly that Message Content Intent looks off, without blocking', async () => {
    check.mockResolvedValue({ ...FOUND, messageContentIntent: false });
    setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    expect(await screen.findByText(/Message Content Intent looks off/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect server' })).not.toBeDisabled();
  });

  it('offers the add link and Check again when the bot is in no server yet', async () => {
    check.mockResolvedValue({ ...FOUND, servers: [] });
    setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    const link = await screen.findByRole('link', { name: 'Add it to a server' });
    expect(link).toHaveAttribute('href', FOUND.installUrl);
    check.mockResolvedValue(FOUND);
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByLabelText('Server')).toBeInTheDocument();
  });

  it('shows the plain sentence when Discord refuses the token', async () => {
    check.mockRejectedValue(
      new Error('Discord did not accept that bot token. Copy it again from the Bot tab of your application.'),
    );
    setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Discord did not accept that bot token');
    expect(screen.queryByRole('button', { name: 'Connect server' })).toBeNull();
  });

  it('shows the reason when connecting is refused and stays open', async () => {
    connect.mockRejectedValue(new Error('Your bot is not in that server yet. Add it, then check again.'));
    const { onConnected } = setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Connect server' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not in that server yet');
    expect(onConnected).not.toHaveBeenCalled();
  });

  it('forgets the check when the token changes, and closes on Cancel', async () => {
    const { onClose } = setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    await screen.findByText('Acme Updates');
    fireEvent.change(screen.getByLabelText('Bot token'), { target: { value: `${TOKEN}y` } });
    expect(screen.queryByText('Acme Updates')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('draws the main button with the shared primary style', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Check bot' })).toHaveClass('btn', 'btn-primary');
  });

  it('keeps the token in a password field', () => {
    setup();
    expect(screen.getByLabelText('Bot token')).toHaveAttribute('type', 'password');
  });

  it('shows no Message Content Intent warning when it is on, and a neutral line when Discord does not say', async () => {
    setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    await screen.findByText('Acme Updates');
    expect(screen.queryByText(/looks off/)).toBeNull();
    expect(screen.queryByText(/could not check/)).toBeNull();
  });

  it('says it could not check, without a warning, when Discord does not report the setting', async () => {
    check.mockResolvedValue({ ...FOUND, messageContentIntent: null });
    setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    expect(await screen.findByText(/could not check Message Content Intent/)).toBeInTheDocument();
    expect(screen.queryByText(/looks off/)).toBeNull();
  });

  it('does not open the next step when it was closed while connecting', async () => {
    let finish: (v: { connectionId: string }) => void = () => undefined;
    connect.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { onConnected } = setup();
    paste();
    fireEvent.click(screen.getByRole('button', { name: 'Check bot' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Connect server' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    finish({ connectionId: 'c9' });
    await Promise.resolve();
    expect(onConnected).not.toHaveBeenCalled();
  });

  it('closes on Escape and is marked as a modal dialog', () => {
    const { onClose } = setup();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
