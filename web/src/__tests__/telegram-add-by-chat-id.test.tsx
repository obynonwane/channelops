import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const addChannel = vi.fn();
vi.mock('../lib/api', () => ({
  connectors: { telegram: { addChannel: (...a: unknown[]) => addChannel(...a) } },
  audiences: { list: () => Promise.resolve({ audiences: [] }) },
}));

import { TelegramAddByChatId } from '../app/(app)/settings/integrations/telegram-add-by-chat-id';

beforeEach(() => vi.clearAllMocks());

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
});
