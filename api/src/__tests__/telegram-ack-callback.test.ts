/**
 * A tap on the Confirm button of a Telegram announcement records the partner's confirmation, for the shared bot and for an
 * organisation's own bot, and never for a token that is unknown or does not belong to the chat the tap came from.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-ack-callback-tests');
vi.stubEnv('APP_URL', 'https://api.example.com');
vi.stubEnv('TELEGRAM_BOT_TOKEN', '999:SHARED-BOT-TOKEN');
vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'shared-webhook-secret');

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const getAck = vi.fn();
const markAck = vi.fn();
const listChannelsOnPlatform = vi.fn();
const getTelegramConnection = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/ack.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAckByTokenAcrossOrgs: getAck,
  markAckAcknowledgedByToken: markAck,
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listChannelsOnPlatformAcrossOrgs: listChannelsOnPlatform,
  findMonitoredChannelsAcrossOrgs: vi.fn().mockResolvedValue([]),
}));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getTelegramConnectionAcrossOrgs: getTelegramConnection,
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const { customBotMeta } = await import('../services/telegram-connector.js');
const app = new Hono().route('/t', telegramRoute);

const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const CONN_ID = '11111111-1111-4111-8111-111111111111';
const OWN_TOKEN = '123456:OWN-BOT-TOKEN';
const OWN_SECRET = 'own-bot-webhook-secret';
const TOKEN = 'a'.repeat(32);

const tap = (data: string, chatId = -1001) => ({
  update_id: 1,
  callback_query: { id: 'cb-1', data, message: { message_id: 77, chat: { id: chatId } } },
});
const post = (path: string, body: unknown, secret: string) =>
  app.request(`/t${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [SECRET_HEADER]: secret },
    body: JSON.stringify(body),
  });
const called = (method: string) => mockFetch.mock.calls.filter((c) => String(c[0]).endsWith(`/${method}`));
const answerText = () => (JSON.parse(String(called('answerCallbackQuery')[0]![1].body)) as { text: string }).text;

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue({ json: async () => ({ ok: true, result: true }) });
  getAck.mockResolvedValue({ partnerId: 'p-1', status: 'pending' });
  listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-1', partnerId: 'p-1', platformConnectionId: CONN_ID }]);
  getTelegramConnection.mockResolvedValue({
    id: CONN_ID,
    orgId: 'org-1',
    meta: customBotMeta('AcmeBot', OWN_TOKEN, OWN_SECRET, { botDisplayName: 'Acme' }),
  });
});

describe('Confirm button on the shared bot', () => {
  it('records the confirmation as a Telegram one, thanks the partner and replaces the button', async () => {
    const res = await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');

    expect(res.status).toBe(200);
    expect(markAck).toHaveBeenCalledWith(expect.anything(), TOKEN, 'telegram');
    expect(called('answerCallbackQuery')[0]![0]).toContain('bot999:SHARED-BOT-TOKEN/');
    expect(answerText()).toBe('Thank you, confirmed.');
    const edit = JSON.parse(String(called('editMessageReplyMarkup')[0]![1].body)) as Record<string, unknown>;
    expect(edit['chat_id']).toBe(-1001);
    expect(edit['message_id']).toBe(77);
  });

  it('says so and changes nothing when the partner has already confirmed', async () => {
    getAck.mockResolvedValue({ partnerId: 'p-1', status: 'acknowledged' });
    await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');

    expect(markAck).not.toHaveBeenCalled();
    expect(answerText()).toBe('Already confirmed. Thank you.');
  });

  it('refuses a confirmation that is not shaped like one, without looking it up', async () => {
    for (const data of ['ack:', 'ack:short', `ack:${'z'.repeat(32)}`, `ack:${TOKEN}${TOKEN}`, 'ack:%27 OR 1=1']) {
      mockFetch.mockClear();
      await post('/webhook', tap(data), 'shared-webhook-secret');
      expect(answerText()).toBe('This confirmation is no longer valid.');
    }
    expect(getAck).not.toHaveBeenCalled();
    expect(markAck).not.toHaveBeenCalled();
  });

  it('refuses a tap that carries no chat, without looking it up', async () => {
    const noChat = { update_id: 1, callback_query: { id: 'cb-1', data: `ack:${TOKEN}`, message: {} } };
    await post('/webhook', noChat, 'shared-webhook-secret');
    expect(answerText()).toBe('This confirmation is no longer valid.');
    expect(getAck).not.toHaveBeenCalled();
    expect(markAck).not.toHaveBeenCalled();
  });

  it('survives a tap whose fields have the wrong type', async () => {
    const odd = { update_id: 1, callback_query: { id: 'cb-1', data: { x: 1 }, message: 'not an object' } };
    const res = await post('/webhook', odd, 'shared-webhook-secret');
    expect(res.status).toBe(200);
    expect(markAck).not.toHaveBeenCalled();
  });

  it("leaves the partner's other group alone: only the group tapped changes, and a later tap in the other says already confirmed", async () => {
    await post('/webhook', tap(`ack:${TOKEN}`, -1001), 'shared-webhook-secret');
    const edits = called('editMessageReplyMarkup').map((c) => JSON.parse(String(c[1].body)) as { chat_id: number });
    expect(edits.map((e) => e.chat_id)).toEqual([-1001]);

    mockFetch.mockClear();
    getAck.mockResolvedValue({ partnerId: 'p-1', status: 'acknowledged' });
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-2', partnerId: 'p-1', platformConnectionId: CONN_ID }]);
    await post('/webhook', tap(`ack:${TOKEN}`, -1002), 'shared-webhook-secret');
    expect(answerText()).toBe('Already confirmed. Thank you.');
    expect(called('editMessageReplyMarkup')).toHaveLength(0);
  });

  it('changes nothing for an unknown token', async () => {
    getAck.mockResolvedValue(undefined);
    await post('/webhook', tap('ack:nope'), 'shared-webhook-secret');

    expect(markAck).not.toHaveBeenCalled();
    expect(answerText()).toBe('This confirmation is no longer valid.');
  });

  it("changes nothing when the tap comes from a chat that is not the partner's", async () => {
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-9', partnerId: 'p-other', platformConnectionId: CONN_ID }]);
    await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');

    expect(markAck).not.toHaveBeenCalled();
    expect(answerText()).toBe('This confirmation is no longer valid.');
  });

  it('ignores a tap on any other button without touching a confirmation', async () => {
    const res = await post('/webhook', tap('noop'), 'shared-webhook-secret');

    expect(res.status).toBe(200);
    expect(getAck).not.toHaveBeenCalled();
    expect(markAck).not.toHaveBeenCalled();
    expect(called('answerCallbackQuery')).toHaveLength(1);
  });

  it('still answers 200 when Telegram cannot be reached, so Telegram does not resend the tap', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));
    const res = await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');

    expect(res.status).toBe(200);
  });
});

describe("Confirm button on an organisation's own bot", () => {
  it("answers through that bot's token and only for that bot's own groups", async () => {
    const res = await post(`/webhook/${CONN_ID}`, tap(`ack:${TOKEN}`), OWN_SECRET);

    expect(res.status).toBe(200);
    expect(markAck).toHaveBeenCalledWith(expect.anything(), TOKEN, 'telegram');
    expect(called('answerCallbackQuery')[0]![0]).toContain(`bot${OWN_TOKEN}/`);
  });

  it('changes nothing when the group belongs to a different connection', async () => {
    listChannelsOnPlatform.mockResolvedValue([{ id: 'ch-1', partnerId: 'p-1', platformConnectionId: 'other-conn' }]);
    await post(`/webhook/${CONN_ID}`, tap(`ack:${TOKEN}`), OWN_SECRET);

    expect(markAck).not.toHaveBeenCalled();
  });
});

describe('secrets', () => {
  it('never puts a bot token or a confirmation token in an error log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockFetch.mockRejectedValue(new Error('network down'));
    await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');
    await post(`/webhook/${CONN_ID}`, tap(`ack:${TOKEN}`), OWN_SECRET);

    const logged = JSON.stringify(errors.mock.calls);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain('SHARED-BOT-TOKEN');
    expect(logged).not.toContain('OWN-BOT-TOKEN');
    errors.mockRestore();
  });

  it('logs only the message when the confirmation lookup fails', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getAck.mockRejectedValue(new Error('db down'));
    await post('/webhook', tap(`ack:${TOKEN}`), 'shared-webhook-secret');
    const res = await post(`/webhook/${CONN_ID}`, tap(`ack:${TOKEN}`), OWN_SECRET);

    expect(res.status).toBe(200);
    expect(errors).toHaveBeenCalledTimes(2);
    for (const call of errors.mock.calls) expect(call.every((a) => typeof a === 'string')).toBe(true);
    errors.mockRestore();
  });
});
