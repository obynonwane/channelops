import { req } from './api';

export type BringChat = { chatId: string; name?: string };
export type WebhookState = 'none' | 'here' | 'elsewhere';
export type BotInspection = {
  botUsername: string;
  botName: string;
  alreadyConnected: boolean;
  webhook: { state: WebhookState; host: string | null; pendingUpdates: number; lastError: string | null };
};
export type ChatCheck = { chatId: string; ok: boolean; name: string; reason?: string; note?: string };
export type BringCommit = {
  botToken: string;
  chats: BringChat[];
  env: 'live' | 'test';
  audience?: string;
  spaceId?: string;
  testText?: string;
};
export type BringOutcome = { connectionId: string; botUsername: string; results: ChatCheck[] };

const BASE_PATH = '/api/connectors/telegram/bring';
const post = <T>(path: string, body: unknown) =>
  req<T>(`${BASE_PATH}${path}`, { method: 'POST', body: JSON.stringify(body) });

export const bringBotApi = {
  inspect: (botToken: string) => post<BotInspection & { ok?: true }>('/inspect', { botToken }),
  check: (botToken: string, chats: BringChat[]) => post<{ results: ChatCheck[] }>('/check', { botToken, chats }),
  chatName: (chatId: string, connectionId?: string) =>
    post<ChatCheck>('/chat-name', { chatId, ...(connectionId && { connectionId }) }),
  commit: (body: BringCommit) => post<BringOutcome>('/commit', body),
};
