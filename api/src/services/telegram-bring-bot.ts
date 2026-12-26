import type { Db } from '../db/index.js';
import { getOwnerDb } from '../database.js';
import { apiPublicUrl } from '../lib/public-url.js';
import type { Caller } from '../lib/space-access.js';
import { findTelegramBotConnection } from '../repositories/platform-connections.js';
import { chatUsedByAnotherOrg } from '../repositories/shared-chats.js';
import { ChannelChoiceError } from '../repositories/channels.js';
import { resolveAddRequest } from './audiences.js';
import { checkBotCanPost } from './telegram-chat-check.js';
import { addTelegramChannel, connectCustomBot, telegramApi } from './telegram-connector.js';

export type BringChat = { chatId: string; name?: string | undefined };
export type ChatResult = { chatId: string; ok: boolean; name: string; reason?: string; note?: string };
export type WebhookState = 'none' | 'here' | 'elsewhere';

export type InspectResult =
  | {
      ok: true;
      botUsername: string;
      botName: string;
      alreadyConnected: boolean;
      webhook: { state: WebhookState; host: string | null; pendingUpdates: number; lastError: string | null };
    }
  | { ok: false; status: 400; error: string };

const BAD_TOKEN = 'Telegram did not accept that token. Copy it again from BotFather.';
const TAKEN = 'Another company already uses this chat.';
const NEEDS_AUDIENCE = 'Choose an audience for these channels.';
const TEST_NOT_SENT = 'Added, but the test message was not sent.';
const ASK_AT_ONCE = 5;

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function webhookOf(hook: Record<string, unknown>) {
  const host = hostOf(String(hook['url'] ?? ''));
  const state: WebhookState = !host ? 'none' : host === hostOf(apiPublicUrl()) ? 'here' : 'elsewhere';
  return {
    state,
    host,
    pendingUpdates: Number(hook['pending_update_count'] ?? 0),
    lastError: hook['last_error_message'] ? String(hook['last_error_message']) : null,
  };
}

/** Reads the bot and where Telegram delivers its messages today. Changes nothing, and never returns the address path. */
export async function inspectBot(db: Db, orgId: string, token: string): Promise<InspectResult> {
  const me = await telegramApi('getMe', undefined, token).catch(() => null);
  const bot = me?.['ok'] ? (me['result'] as Record<string, unknown>) : null;
  if (!bot) return { ok: false, status: 400, error: BAD_TOKEN };
  const botUsername = String(bot['username'] ?? '');
  const info = await telegramApi('getWebhookInfo', undefined, token).catch(() => null);
  return {
    ok: true,
    botUsername,
    botName: String(bot['first_name'] ?? botUsername),
    alreadyConnected: Boolean(await findTelegramBotConnection(db, orgId, botUsername)),
    webhook: webhookOf((info?.['ok'] ? info['result'] : {}) as Record<string, unknown>),
  };
}

async function checkOne(orgId: string, token: string, line: BringChat): Promise<ChatResult> {
  const chat = await telegramApi('getChat', { chat_id: line.chatId }, token).catch(() => null);
  const title = chat?.['ok'] ? String((chat['result'] as Record<string, unknown>)['title'] ?? '') : '';
  const name = line.name?.trim() || title;
  const reach = await checkBotCanPost(token, line.chatId);
  if (!reach.ok) return { chatId: line.chatId, ok: false, name, reason: reach.reason };
  if (await chatUsedByAnotherOrg(getOwnerDb(), orgId, 'telegram', line.chatId)) {
    return { chatId: line.chatId, ok: false, name, reason: TAKEN };
  }
  return { chatId: line.chatId, ok: true, name };
}

function distinct(chats: BringChat[]): BringChat[] {
  const seen = new Map<string, BringChat>();
  for (const c of chats) {
    const chatId = c.chatId.trim();
    if (chatId && !seen.has(chatId)) seen.set(chatId, { ...c, chatId });
  }
  return [...seen.values()];
}

/** Asks Telegram about each chat, a few at a time. One result per chat, in the order given; a bad one never stops the rest. */
export async function checkChats(orgId: string, token: string, chats: BringChat[]): Promise<ChatResult[]> {
  const lines = distinct(chats);
  const out: ChatResult[] = [];
  for (let i = 0; i < lines.length; i += ASK_AT_ONCE) {
    out.push(...(await Promise.all(lines.slice(i, i + ASK_AT_ONCE).map((l) => checkOne(orgId, token, l)))));
  }
  return out;
}

export type BringInput = {
  token: string;
  env: 'live' | 'test';
  chats: BringChat[];
  audience?: string | undefined;
  spaceId?: string | undefined;
  testText?: string | undefined;
};
export type BringResult =
  | { ok: true; connectionId: string; botUsername: string; results: ChatResult[] }
  | { ok: false; status: 400 | 502; error: string };

type Placement = Extract<Awaited<ReturnType<typeof resolveAddRequest>>, { ok: true }>['placement'];
type AddOne = {
  db: Db;
  caller: Caller;
  connectionId: string;
  input: BringInput;
  line: BringChat;
  checked: ChatResult;
  placement: Placement;
};

const fail = (checked: ChatResult, reason: string): ChatResult => ({ ...checked, ok: false, reason });
const audiencesOf = (input: BringInput): string[] => (input.audience?.trim() ? [input.audience.trim()] : []);

async function addOne({ db, caller, connectionId, input, line, checked, placement }: AddOne): Promise<ChatResult> {
  try {
    await addTelegramChannel(db, caller.orgId, {
      chatId: line.chatId,
      chatName: checked.name || line.chatId,
      env: input.env,
      connectionId,
      ...placement,
    });
    if (input.testText && !(await sendTest(input.token, line.chatId, input.testText))) {
      return { ...checked, note: TEST_NOT_SENT };
    }
    return checked;
  } catch (err) {
    return fail(checked, err instanceof ChannelChoiceError ? err.message : 'We could not add this channel.');
  }
}

async function sendTest(token: string, chatId: string, text: string): Promise<boolean> {
  const sent = await telegramApi('sendMessage', { chat_id: chatId, text }, token).catch(() => null);
  return Boolean(sent?.['ok']);
}

/** Checks every chat first. Only when at least one can be added is the bot connected, then each good chat is added. */
export async function bringBot(db: Db, caller: Caller, input: BringInput): Promise<BringResult> {
  if (input.env === 'live' && audiencesOf(input).length === 0) return { ok: false, status: 400, error: NEEDS_AUDIENCE };
  const lines = distinct(input.chats);
  const checked = await checkChats(caller.orgId, input.token, lines);
  if (!checked.some((r) => r.ok)) {
    return { ok: false, status: 400, error: 'None of these channels can be added yet. Nothing was changed.' };
  }
  const add = await resolveAddRequest(db, caller, { spaceId: input.spaceId, audiences: audiencesOf(input) });
  if (!add.ok) return { ok: false, status: 400, error: `${add.error} Nothing was changed.` };
  const connected = await connectCustomBot(db, caller.orgId, input.token).catch(() => null);
  if (!connected) return { ok: false, status: 502, error: 'We could not reach Telegram. Nothing was changed.' };
  if (!connected.ok) return connected;
  const results: ChatResult[] = [];
  for (const [i, line] of lines.entries()) {
    const result = checked[i]!;
    const connectionId = connected.connectionId;
    const placement = add.placement;
    results.push(
      result.ok ? await addOne({ db, caller, connectionId, input, line, checked: result, placement }) : result,
    );
  }
  return { ok: true, connectionId: connected.connectionId, botUsername: connected.botUsername, results };
}
