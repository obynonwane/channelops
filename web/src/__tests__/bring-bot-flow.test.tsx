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

describe('BringBotFlow step 2: the channels', () => {
  async function toChannels() {
    await lookUp('none');
    press('Continue');
    await screen.findByLabelText('Chat IDs');
  }

  it('refuses a line that is not a chat ID without asking Telegram', async () => {
    await toChannels();
    type('Chat IDs', 'hello there');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('hello there');
    expect(api.check).not.toHaveBeenCalled();
  });

  it('needs an audience for live channels', async () => {
    await toChannels();
    type('Chat IDs', '-1001');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('audience');
    expect(api.check).not.toHaveBeenCalled();
  });

  it('shows one result per channel, with the reason for a bad one, and goes on only with a good one', async () => {
    api.check.mockResolvedValue({
      results: [
        { chatId: '-1001', ok: true, name: 'Validators chat' },
        {
          chatId: '-1002',
          ok: false,
          name: '-1002',
          reason: 'The bot is not in that chat yet. Add it first, then try again.',
        },
      ],
    });
    await toChannels();
    type('Chat IDs', '-1001\n-1002, Second');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    expect(screen.getByText(/not in that chat yet/)).toBeTruthy();
    expect(api.check).toHaveBeenCalledWith('123:SECRET', [{ chatId: '-1001' }, { chatId: '-1002', name: 'Second' }]);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('cannot go on when no channel is ready', async () => {
    api.check.mockResolvedValue({ results: [{ chatId: '-1', ok: false, name: '-1', reason: 'No.' }] });
    await toChannels();
    type('Chat IDs', '-1');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('No.');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('refuses more than 30 channels', async () => {
    await toChannels();
    type('Chat IDs', Array.from({ length: 31 }, (_, i) => `-${i + 1}`).join('\n'));
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    expect((await screen.findByRole('alert')).textContent).toContain('30');
    expect(api.check).not.toHaveBeenCalled();
  });
});

describe('BringBotFlow step 3: confirm', () => {
  async function toConfirm() {
    api.check.mockResolvedValue({ results: [{ chatId: '-1001', ok: true, name: 'Validators chat' }] });
    await lookUp('none');
    press('Continue');
    type('Chat IDs', '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    press('Continue');
    await screen.findByRole('button', { name: 'Move this bot here' });
  }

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
    type('Chat IDs', '-1001');
    type('Audience for these channels', 'Validators');
    press('Check these channels');
    await screen.findByText('Validators chat');
    press('Continue');
    press('Move this bot here');
    await screen.findByText(/test message was not sent/);
    expect(screen.getByText(/Another company already uses this chat/)).toBeTruthy();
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
