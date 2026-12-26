import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const addChannel = vi.fn();
const chatName = vi.hoisted(() => vi.fn());
vi.mock('../lib/bring-bot-api', () => ({ bringBotApi: { chatName } }));
vi.mock('../components/AddingToSpace', () => ({ default: () => null }));
vi.mock('../lib/api', () => ({
  connectors: { telegram: { addChannel: (...a: unknown[]) => addChannel(...a) } },
  audiences: { list: () => Promise.resolve({ audiences: [] }) },
}));

const bots = vi.hoisted(() => ({ list: [] as Array<{ id: string; name: string; status: string }> }));
vi.mock('../lib/use-telegram-bots', () => ({ useTelegramBots: () => bots.list }));

import { TelegramAddByChatId } from '../app/(app)/settings/integrations/telegram-add-by-chat-id';

beforeEach(() => {
  vi.clearAllMocks();
  bots.list = [];
});

function fillAndOpen() {
  fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
  fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: ' -1001234 ' } });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Partner news ' } });
  fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'Partners' } });
  fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
}

describe('TelegramAddByChatId', () => {
  it('tells the operator to make the bot an admin', () => {
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    expect(screen.getByText('admin')).toBeTruthy();
  });

  it('keeps Add disabled until both fields and an audience are filled', () => {
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    expect((screen.getByText('Add') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends the trimmed chat ID and name, confirms, and tells the page to refresh', async () => {
    addChannel.mockResolvedValueOnce({ channel: { id: 'c-1', name: 'Partner news' } });
    const onAdded = vi.fn();
    render(<TelegramAddByChatId onAdded={onAdded} />);
    fillAndOpen();
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(addChannel).toHaveBeenCalledWith({
      chatId: '-1001234',
      chatName: 'Partner news',
      env: 'live',
      audiences: ['Partners'],
    });
    expect(screen.getByText('Partner news')).toBeTruthy();
  });

  it('offers no bot choice with one bot, and lets the operator pick with several', async () => {
    bots.list = [{ id: 'b1', name: '@first_bot', status: 'active' }];
    const { unmount } = render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    expect(screen.queryByLabelText('Add the group through')).toBeNull();
    unmount();

    bots.list = [
      { id: 'b1', name: '@first_bot', status: 'active' },
      { id: 'b2', name: '@second_bot', status: 'active' },
    ];
    addChannel.mockResolvedValueOnce({ channel: { id: 'c-1', name: 'Partner news' } });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fillAndOpen();
    fireEvent.change(screen.getByLabelText('Add the group through'), { target: { value: 'b2' } });
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(addChannel).toHaveBeenCalled());
    expect(addChannel).toHaveBeenCalledWith(expect.objectContaining({ connectionId: 'b2' }));
  });

  it('shows a plain message when the add fails', async () => {
    addChannel.mockRejectedValueOnce(new Error('400'));
    const onAdded = vi.fn();
    render(<TelegramAddByChatId onAdded={onAdded} />);
    fillAndOpen();
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(screen.getByText(/could not add that chat/)).toBeTruthy());
    expect(onAdded).not.toHaveBeenCalled();
  });

  it("shows the server's own reason when it gives one", async () => {
    addChannel.mockRejectedValueOnce(new Error('You have reached the channel limit for your plan.'));
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fillAndOpen();
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(screen.getByText(/channel limit for your plan/)).toBeTruthy());
  });

  it('forgets the earlier confirmation when the form is opened again', async () => {
    addChannel.mockResolvedValueOnce({ channel: { id: 'c-1', name: 'Partner news' } });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fillAndOpen();
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(screen.getByText('Partner news')).toBeTruthy());
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Partner news')).toBeNull();
  });

  it('adds a test channel with no audience', async () => {
    addChannel.mockResolvedValueOnce({ channel: { id: 'c-2', name: 'Team test' } });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1009' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Team test' } });
    fireEvent.click(screen.getByLabelText(/^Test/));
    const add = screen.getByText('Add') as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await waitFor(() =>
      expect(addChannel).toHaveBeenCalledWith({ chatId: '-1009', chatName: 'Team test', env: 'test', audiences: [] }),
    );
  });

  it('fills the Name from Telegram when the chat ID is left, and the person can change it', async () => {
    chatName.mockResolvedValue({ chatId: '-1001234', ok: true, name: 'Partner news' });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1001234' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Partner news'));
    expect(chatName).toHaveBeenCalledWith('-1001234', undefined);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My name' } });
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('My name');
  });

  it('keeps a name that was typed, and shows the reason when the chat cannot be used', async () => {
    chatName.mockResolvedValue({ chatId: '-1', ok: false, name: '-1', reason: 'The bot is not in that chat yet.' });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Typed' } });
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    expect(await screen.findByText('The bot is not in that chat yet.')).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Typed');
  });

  it('clears a name Telegram filled when the chat ID changes', async () => {
    chatName.mockResolvedValue({ chatId: '-1001234', ok: true, name: 'Partner news' });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1001234' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Partner news'));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1009999' } });
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('');
  });

  it('ignores a late answer for a chat ID that is no longer in the box', async () => {
    let answerA: (v: unknown) => void = () => {};
    chatName.mockImplementationOnce(() => new Promise((r) => (answerA = r)));
    chatName.mockResolvedValueOnce({ chatId: '-2002', ok: true, name: 'Chat B' });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1001' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-2002' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Chat B'));
    answerA({ chatId: '-1001', ok: true, name: 'Chat A' });
    await Promise.resolve();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Chat B');
  });

  it('leaves the Name empty when Telegram gives no title', async () => {
    chatName.mockResolvedValue({ chatId: '-1001234', ok: true, name: '' });
    render(<TelegramAddByChatId onAdded={vi.fn()} />);
    fireEvent.click(screen.getByText(/Add a channel or group by chat ID/));
    fireEvent.change(screen.getByLabelText('Chat ID'), { target: { value: '-1001234' } });
    fireEvent.blur(screen.getByLabelText('Chat ID'));
    await waitFor(() => expect(chatName).toHaveBeenCalled());
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('');
  });
});
