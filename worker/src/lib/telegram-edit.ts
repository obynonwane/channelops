import { sanitizeTelegramHtml, splitTelegramHtml, TELEGRAM_PART_LIMIT } from './telegram-text.js';

export type ReplyMarkup = { inline_keyboard: { text: string; callback_data: string }[][] };

export const confirmButton = (ackToken: string | null | undefined): ReplyMarkup | undefined =>
  ackToken ? { inline_keyboard: [[{ text: 'Confirm', callback_data: `ack:${ackToken}` }]] } : undefined;

/** What the button shows after a correction: the partner's own state, so a correction never un-confirms anyone. */
export function buttonAfterCorrection(state: { token: string; acknowledged: boolean } | null): ReplyMarkup | undefined {
  if (!state) return undefined;
  return state.acknowledged
    ? { inline_keyboard: [[{ text: '✓ Confirmed', callback_data: 'done' }]] }
    : confirmButton(state.token);
}

const fitsOneMessage = (text: string) => sanitizeTelegramHtml(text).length <= TELEGRAM_PART_LIMIT;

/** A message sent in several parts cannot be edited as one, so a long original or correction goes out as a new message. */
export const telegramEditable = (originalSource: string, correctedSource: string) =>
  fitsOneMessage(originalSource) && fitsOneMessage(correctedSource);

/**
 * The messages to edit in place for this correction, in order, or null when a new message must be sent instead: the
 * stored ids must be as many as the corrected text has parts. A delivery with no stored ids is edited only when it was
 * one message before and is one message now.
 */
export function editTargets(
  messageIds: string[] | null | undefined,
  messageId: string | null | undefined,
  originalSource: string,
  correctedSource: string,
): string[] | null {
  if (messageIds && messageIds.length > 0) {
    const parts = splitTelegramHtml(sanitizeTelegramHtml(correctedSource)).length;
    return messageIds.length === parts ? messageIds : null;
  }
  return messageId && telegramEditable(originalSource, correctedSource) ? [messageId] : null;
}

/** Some parts were edited and a later one was refused, so the message now mixes old and new text. */
export class PartialEditError extends Error {}

const MAX_EDIT_WAIT_SECONDS = 30;

async function editOnePart(token: string, body: Record<string, unknown>): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (data['ok']) return null;
    const retryAfter = Number((data['parameters'] as { retry_after?: unknown } | undefined)?.retry_after ?? 0);
    if (res.status === 429 && attempt === 0 && retryAfter > 0 && retryAfter <= MAX_EDIT_WAIT_SECONDS) {
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      continue;
    }
    return String(data['description'] ?? '');
  }
}

/**
 * Edits each message in place with its part of the corrected text; the markup goes on the last part. Throws
 * PartialEditError when a part fails after an earlier one was edited, so the caller can send the correction instead.
 */
export async function editTelegramParts(
  token: string,
  chatId: string,
  ids: string[],
  correctedSource: string,
  markup?: ReplyMarkup,
): Promise<void> {
  const parts = splitTelegramHtml(sanitizeTelegramHtml(correctedSource));
  for (const [index, id] of ids.entries()) {
    const reason = await editOnePart(token, {
      chat_id: chatId,
      message_id: parseInt(id, 10),
      text: parts[index] ?? '',
      parse_mode: 'HTML',
      ...(markup && index === ids.length - 1 && { reply_markup: markup }),
    });
    if (reason === null || reason.includes('message is not modified')) continue;
    const message = `Telegram edit error: ${reason}`;
    throw index > 0 ? new PartialEditError(message) : new Error(message);
  }
}
