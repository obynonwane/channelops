import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ inspect: vi.fn(), check: vi.fn(), commit: vi.fn() }));
vi.mock('../lib/bring-bot-api', () => ({ bringBotApi: api }));
const audiences = vi.hoisted(() => ({ allAudiences: vi.fn() }));
vi.mock('../lib/all-audiences', () => audiences);

import BringBotFlow from '../components/BringBotFlow';

const found = (state: 'none' | 'here' | 'elsewhere', extra: Record<string, unknown> = {}) => ({
  botUsername: 'old_bot',
  botName: 'Old Bot',
  alreadyConnected: false,
  webhook: { state, host: state === 'elsewhere' ? 'old.example.com' : null, pendingUpdates: 0, lastError: null },
  ...extra,
});

beforeEach(() => {
  vi.resetAllMocks();
  audiences.allAudiences.mockResolvedValue([{ id: 'a1', name: 'Validators' }]);
});
afterEach(cleanup);

const open = () => fireEvent.click(screen.getByRole('button', { name: /Move a bot you already use here/ }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

async function lookUp(state: 'none' | 'here' | 'elsewhere' = 'none', onDone: () => void = () => {}) {
  api.inspect.mockResolvedValue(found(state));
  render(<BringBotFlow onDone={onDone} />);
  open();
  type('Bot token', '123:SECRET');
  press('Look up the bot');
  await screen.findByText('@old_bot');
}

describe('BringBotFlow step 1: the bot', () => {
  it('ignores an answer for a token that was edited while it was being looked up', async () => {
    let answer: (v: unknown) => void = () => {};
    api.inspect.mockImplementation(() => new Promise((r) => (answer = r)));
    render(<BringBotFlow onDone={() => {}} />);
    open();
    type('Bot token', '123:OLD');
    press('Look up the bot');
    type('Bot token', '123:NEW');
    answer(found('none'));
    await Promise.resolve();
    expect(screen.queryByText('@old_bot')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('stays folded until it is asked for, and keeps the token out of sight', () => {
    render(<BringBotFlow onDone={() => {}} />);
    expect(screen.queryByLabelText('Bot token')).toBeNull();
    open();
    expect((screen.getByLabelText('Bot token') as HTMLInputElement).type).toBe('password');
  });

  it('says in plain words when Telegram does not accept the token', async () => {
    api.inspect.mockRejectedValue(new Error('Telegram did not accept that token. Copy it again from BotFather.'));
    render(<BringBotFlow onDone={() => {}} />);
    open();
    type('Bot token', 'bad');
    press('Look up the bot');
    expect((await screen.findByRole('alert')).textContent).toContain('Telegram did not accept that token');
  });

  it('asks for a tick before going on when the bot delivers somewhere else today', async () => {
    await lookUp('elsewhere');
    expect(screen.getByText(/old\.example\.com/)).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I understand/));
    expect(next.disabled).toBe(false);
  });

  it('lets a bot with nothing set go on without a tick', async () => {
    await lookUp('none');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByLabelText(/I understand/)).toBeNull();
  });

  it('never shows the token again once the bot is found', async () => {
    await lookUp('none');
    expect(document.body.textContent).not.toContain('SECRET');
  });
});

const rowName = (n: number, v: string) => type(`Name ${n}`, v);
const rowId = (n: number, v: string) => {
  type(`Chat ID ${n}`, v);
  rowName(n, `Channel ${n}`);
};
const addRow = () => press('Add another channel');
const paste = (label: string, text: string) =>
  fireEvent.paste(screen.getByLabelText(label), { clipboardData: { getData: () => text } });

describe('BringBotFlow step 2: the channels', () => {
  async function toChannels() {
    await lookUp('none');
    press('Continue');
    await screen.findByLabelText('Chat ID 1');
  }

  it('starts with one row, two boxes, and no format to remember', async () => {
    await toChannels();
    expect(screen.getByLabelText('Name 1')).toBeTruthy();
    expect(screen.queryByLabelText('Chat ID 2')).toBeNull();
    expect(document.body.textContent).not.toMatch(/after a comma/);
  });

  it('adds and removes rows, always keeping one', async () => {
    await toChannels();
    addRow();
    expect(screen.getByLabelText('Chat ID 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove channel 2' }));
    expect(screen.queryByLabelText('Chat ID 2')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove channel 1' })).toBeNull();
  });

  it('turns several pasted IDs, one per line, into one row each', async () => {
    await toChannels();
    paste('Chat ID 1', '-1001\n-1002\n-1003');
    expect((screen.getByLabelText('Chat ID 3') as HTMLInputElement).value).toBe('-1003');
    expect((screen.getByLabelText('Chat ID 1') as HTMLInputElement).value).toBe('-1001');
  });

  it('keeps only the first 30 of a longer paste and says so', async () => {
    await toChannels();
    paste('Chat ID 1', Array.from({ length: 31 }, (_, i) => `-${i + 1}`).join('\n'));
    expect(screen.getByLabelText('Chat ID 30')).toBeTruthy();
    expect(screen.queryByLabelText('Chat ID 31')).toBeNull();
    expect(screen.getByText(/first 30/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Add another channel' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('refuses an entry that is not a chat ID without asking Telegram', async () => {
    await toChannels();
    rowId(1, 'hello there');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('hello there');
    expect(api.check).not.toHaveBeenCalled();
  });

  it('needs an audience for live channels', async () => {
    await toChannels();
    rowId(1, '-1001');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('audience');
    expect(api.check).not.toHaveBeenCalled();
  });

  it('shows the existing audiences to pick, and says when a typed name is new', async () => {
    await toChannels();
    expect(screen.getByText('Pick an existing audience, or type a new name.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Validators' }));
    expect((screen.getByLabelText('Audience for these channels') as HTMLInputElement).value).toBe('Validators');
    type('Audience for these channels', 'Brand new');
    expect(screen.getByText(/“Brand new” is a new audience/)).toBeTruthy();
  });

  it('fills the Name box from Telegram once the chat ID is entered, and keeps a name that was typed', async () => {
    await toChannels();
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators Announcements' }] });
    type('Chat ID 1', '-1001');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    await waitFor(() =>
      expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('Validators Announcements'),
    );
    type('Name 1', 'My own name');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('My own name');
    expect(api.check).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite a name typed while the lookup is running', async () => {
    await toChannels();
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'From Telegram' }] });
    type('Chat ID 1', '-1001');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    type('Name 1', 'Typed first');
    await waitFor(() => expect(api.check).toHaveBeenCalled());
    expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('Typed first');
  });

  it('shows the reason at once and leaves the Name box empty when the chat cannot be used', async () => {
    await toChannels();
    api.check.mockResolvedValue({
      results: [{ chatId: '-1002', ok: false, name: '-1002', reason: 'The bot is not in that chat yet.' }],
    });
    type('Chat ID 1', '-1002');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    expect(await screen.findByText(/The bot is not in that chat yet/)).toBeTruthy();
    expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('');
  });

  it('clears a name that Telegram filled when the chat ID is changed', async () => {
    await toChannels();
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators Announcements' }] });
    type('Chat ID 1', '-1001');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    await waitFor(() => expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).not.toBe(''));
    type('Chat ID 1', '-1009');
    expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('');
  });

  it('asks again when a chat that was not ready is left once more', async () => {
    await toChannels();
    api.check.mockResolvedValueOnce({
      results: [{ chatId: '-1001', ok: false, name: '', reason: 'The bot is not in that chat yet.' }],
    });
    api.check.mockResolvedValueOnce({ results: [{ chatId: '-1001', ok: true, name: 'Now ready' }] });
    type('Chat ID 1', '-1001');
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    expect(await screen.findByText(/not in that chat yet/)).toBeTruthy();
    fireEvent.blur(screen.getByLabelText('Chat ID 1'));
    await waitFor(() => expect((screen.getByLabelText('Name 1') as HTMLInputElement).value).toBe('Now ready'));
    expect(api.check).toHaveBeenCalledTimes(2);
  });

  it('needs a name on every row and says which one is missing', async () => {
    await toChannels();
    type('Chat ID 1', '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('Add a name for -1001');
    expect(api.check).not.toHaveBeenCalled();
    expect(screen.queryByText(/optional/i)).toBeNull();
  });

  it('needs at least one chat ID', async () => {
    await toChannels();
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('chat ID');
    expect(api.check).not.toHaveBeenCalled();
  });

  it('shows the result on each row, with the reason for a bad one, and goes on only with a good one', async () => {
    api.check.mockResolvedValue({
      results: [
        { chatId: '-1001', ok: true, name: 'Validators chat' },
        {
          chatId: '-1002',
          ok: false,
          name: 'Second',
          reason: 'The bot is not in that chat yet. Add it first, then try again.',
        },
      ],
    });
    await toChannels();
    rowId(1, '-1001');
    addRow();
    rowId(2, '-1002');
    rowName(2, 'Second');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    expect(screen.getByText(/not in that chat yet/)).toBeTruthy();
    expect(api.check).toHaveBeenCalledWith('123:SECRET', [
      { chatId: '-1001', name: 'Channel 1' },
      { chatId: '-1002', name: 'Second' },
    ]);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('forgets the results when a row changes, so only a fresh check can be confirmed', async () => {
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators chat' }] });
    await toChannels();
    rowId(1, '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    rowId(1, '-1009');
    expect(screen.queryByText('Validators chat')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('cannot go on when no channel is ready', async () => {
    api.check.mockResolvedValue({ results: [{ chatId: '-1', ok: false, name: '-1', reason: 'No.' }] });
    await toChannels();
    rowId(1, '-1');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('No.');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('BringBotFlow step 3: confirm', () => {
  async function toConfirm() {
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators chat' }] });
    await lookUp('none');
    press('Continue');
    rowId(1, '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    press('Continue');
    await screen.findByRole('button', { name: 'Move this bot here' });
  }

  it('names the bot it is about to move, so nobody confirms the wrong one', async () => {
    await toConfirm();
    expect(screen.getByText(/@old_bot/).textContent).toContain('@old_bot');
  });

  it('sends no test message unless asked, and offers editable text when asked', async () => {
    api.commit.mockResolvedValue({
      connectionId: 'c1',
      botUsername: 'old_bot',
      results: [{ chatId: '-1001', ok: true, name: 'Validators chat' }],
    });
    await toConfirm();
    expect(screen.queryByLabelText('Test message')).toBeNull();
    press('Move this bot here');
    await screen.findByText(/Added/);
    expect(api.commit.mock.calls[0]![0]).not.toHaveProperty('testText');
  });

  it('sends the edited test text', async () => {
    api.commit.mockResolvedValue({ connectionId: 'c1', botUsername: 'old_bot', results: [] });
    await toConfirm();
    fireEvent.click(screen.getByLabelText('Send a test message to each channel'));
    expect((screen.getByLabelText('Test message') as HTMLTextAreaElement).value).toBe('Test message, please ignore.');
    type('Test message', 'Hello partners');
    press('Move this bot here');
    await waitFor(() => expect(api.commit).toHaveBeenCalled());
    expect(api.commit.mock.calls[0]![0]).toMatchObject({
      botToken: '123:SECRET',
      env: 'live',
      audience: 'Validators',
      testText: 'Hello partners',
      chats: [{ chatId: '-1001' }],
    });
  });

  it('shows what happened to each channel, including a test message that did not go out, then finishes', async () => {
    const onDone = vi.fn();
    api.commit.mockResolvedValue({
      connectionId: 'c1',
      botUsername: 'old_bot',
      results: [
        { chatId: '-1001', ok: true, name: 'Validators chat', note: 'Added, but the test message was not sent.' },
        { chatId: '-1002', ok: false, name: 'Other', reason: 'Another company already uses this chat.' },
      ],
    });
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators chat' }] });
    await lookUp('none', onDone);
    press('Continue');
    rowId(1, '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    press('Continue');
    press('Move this bot here');
    await screen.findByText(/test message was not sent/);
    expect(screen.getByText(/Another company already uses this chat/)).toBeTruthy();
    expect(screen.getByText('Validators chat').parentElement?.textContent).toContain('Validators chat · Added');
    press('Done');
    expect(onDone).toHaveBeenCalled();
  });

  it('says why when the move fails and lets the person try again', async () => {
    api.commit.mockRejectedValue(new Error('None of these channels can be added yet. Nothing was changed.'));
    await toConfirm();
    press('Move this bot here');
    expect((await screen.findByRole('alert')).textContent).toContain('Nothing was changed');
    expect((screen.getByRole('button', { name: 'Move this bot here' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
