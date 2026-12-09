import { decryptSecret } from '../db/index.js';
import { confirmButton, type ReplyMarkup } from '../lib/telegram-edit.js';
import { deadTelegramChat, isDeadChannel } from '../lib/send-errors.js';
import { attachmentNote, fileNameOf, type SendResult } from '../lib/send-result.js';
import { sanitizeTelegramHtml, splitTelegramHtml, stripTelegramHtml } from '../lib/telegram-text.js';

const MAX_WAIT_SECONDS = 60;
const MAX_TRIES = 3;
// Total rate-limit waiting for one message's attachments; waits between its text parts are limited per part.
const ATTACHMENT_WAIT_BUDGET_SECONDS = 120;
const BUDGET_SPENT_NOTE = 'Telegram kept limiting sends, so we stopped waiting.';

class WaitBudgetSpent extends Error {}
const PLAIN_TEXT_NOTE = 'Sent as plain text, because Telegram could not read the formatting.';

interface PartOutcome {
  messageId: string;
  plainText: boolean;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function callTelegram(token: string, method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const rateLimited = res.status === 429 || data['error_code'] === 429;
  const retryAfter = Number((data['parameters'] as { retry_after?: unknown } | undefined)?.retry_after ?? 1) || 1;
  return { data, rateLimited, retryAfter, httpOk: res.ok !== false };
}

/**
 * Waits out a short rate limit; a long one, too many in a row, or more than the budget allows fails with the plain
 * message. The budget is the time left for a whole group of sends.
 */
async function pauseForRateLimit(retryAfter: number, tries: number, budget?: { left: number }): Promise<void> {
  if (retryAfter > MAX_WAIT_SECONDS || tries >= MAX_TRIES) {
    throw new Error(`Telegram asked us to wait ${retryAfter} seconds before sending again.`);
  }
  if (budget) {
    if (retryAfter > budget.left) throw new WaitBudgetSpent(BUDGET_SPENT_NOTE);
    budget.left -= retryAfter;
  }
  await sleep(retryAfter * 1000);
}

/** One message: waits out a short rate limit, and resends as plain text when Telegram cannot read the formatting. */
async function sendPart(
  token: string,
  chatId: string,
  html: string,
  replyMarkup: ReplyMarkup | undefined,
): Promise<PartOutcome> {
  let plainText = false;
  let rateLimitedTries = 0;
  for (;;) {
    const body = plainText
      ? { chat_id: chatId, text: stripTelegramHtml(html) }
      : { chat_id: chatId, text: html, parse_mode: 'HTML' };
    const { data, rateLimited, retryAfter } = await callTelegram(token, 'sendMessage', {
      ...body,
      ...(replyMarkup && { reply_markup: replyMarkup }),
    });
    if (data['ok']) {
      return { messageId: String((data['result'] as Record<string, unknown>)['message_id']), plainText };
    }
    if (rateLimited) {
      rateLimitedTries += 1;
      await pauseForRateLimit(retryAfter, rateLimitedTries);
    } else if (!plainText && description(data).includes("can't parse entities")) {
      plainText = true;
    } else {
      throw sendFailure(data);
    }
  }
}

function description(data: Record<string, unknown>): string {
  return typeof data['description'] === 'string' ? data['description'] : 'Telegram did not give a reason';
}

function sendFailure(data: Record<string, unknown>): Error {
  const reason = description(data);
  return deadTelegramChat(Number(data['error_code'] ?? 0), reason) ?? new Error(`Telegram send error: ${reason}`);
}

function missingPartsNote(failedAt: number, total: number, err: unknown, lostButton: boolean): string {
  const reason = err instanceof Error ? err.message : String(err);
  const which = failedAt === total ? `part ${total} of ${total}` : `parts ${failedAt} to ${total} of ${total}`;
  return `Sent, but ${which} did not arrive: ${reason.replace(/^Telegram send error: /, '').replace(/\.$/, '')}.${lostButton ? ' The Confirm button did not arrive.' : ''}`;
}

/** The first part must go out, or the send fails. A later part that fails is reported, so a retry does not repeat what was already sent. */
async function sendParts(token: string, chatId: string, parts: string[], confirm: ReplyMarkup | undefined) {
  const notes: string[] = [];
  const messageIds: string[] = [];
  let plain = false;
  for (const [index, html] of parts.entries()) {
    const markup = index === parts.length - 1 ? confirm : undefined;
    try {
      const sent = await sendPart(token, chatId, html, markup);
      messageIds.push(sent.messageId);
      plain = plain || sent.plainText;
    } catch (err) {
      if (index === 0) throw err;
      notes.push(missingPartsNote(index + 1, parts.length, err, confirm !== undefined));
      break;
    }
  }
  if (plain) notes.unshift(PLAIN_TEXT_NOTE);
  return { messageId: messageIds[0] ?? '', messageIds, notes };
}

/** One attachment, waiting out a short rate limit the way a message does. Returns false when it did not arrive. */
async function sendAttachment(token: string, chatId: string, url: string, budget: { left: number }): Promise<boolean> {
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(fileNameOf(url));
  const method = isImage ? 'sendPhoto' : 'sendDocument';
  for (let tries = 1; ; tries += 1) {
    const { data, httpOk, rateLimited, retryAfter } = await callTelegram(token, method, {
      chat_id: chatId,
      [isImage ? 'photo' : 'document']: url,
    });
    if (!rateLimited) return httpOk && data['ok'] !== false;
    await pauseForRateLimit(retryAfter, tries, budget);
  }
}

async function sendAttachments(token: string, chatId: string, urls: string[]): Promise<string | undefined> {
  const failed: string[] = [];
  let waitNote = '';
  const budget = { left: ATTACHMENT_WAIT_BUDGET_SECONDS };
  for (const [index, url] of urls.entries()) {
    try {
      if (!(await sendAttachment(token, chatId, url, budget))) failed.push(fileNameOf(url));
    } catch (err) {
      if (err instanceof WaitBudgetSpent) {
        failed.push(...urls.slice(index).map(fileNameOf));
        waitNote = ` ${err.message}`;
        break;
      }
      failed.push(fileNameOf(url));
      if (err instanceof Error && err.message.startsWith('Telegram asked us to wait')) waitNote = ` ${err.message}`;
    }
  }
  const note = attachmentNote(failed, urls.length);
  return note && note + waitNote;
}

function messageParts(payload: { title: string; text: string }, displayName: string | null | undefined): string[] {
  if (!payload.text.trim()) throw new Error('This announcement has no text to send to Telegram.');
  const orgPrefix = displayName ? `<b>${escapeHtml(displayName)}</b>\n` : '';
  const heading = payload.title ? `${orgPrefix}<b>${escapeHtml(payload.title)}</b>\n\n` : orgPrefix;
  const parts = splitTelegramHtml(heading + sanitizeTelegramHtml(payload.text));
  if (parts.length === 0) throw new Error('This announcement has no text to send to Telegram.');
  return parts;
}

export async function sendTelegramMessage(
  encryptedToken: string | undefined,
  chatId: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  branding?: { displayName?: string | null },
  options?: { ackToken?: string | null },
): Promise<SendResult> {
  // Shared-bot model: no per-org encrypted token — use the server env var.
  const token = encryptedToken ? decryptSecret(encryptedToken) : (process.env['TELEGRAM_BOT_TOKEN'] ?? '');
  const parts = messageParts(payload, branding?.displayName);

  try {
    const { messageId, messageIds, notes } = await sendParts(token, chatId, parts, confirmButton(options?.ackToken));
    const attachments = await sendAttachments(token, chatId, payload.attachmentUrls ?? []);
    if (attachments) notes.push(attachments);
    return { messageId, messageIds, ...(notes.length > 0 && { note: notes.join(' ') }) };
  } catch (err) {
    throw encryptedToken ? err : sharedBotFault(err);
  }
}

/** A 401 on the shared bot is our token failing, not the customer's connection, so it must not revoke theirs. */
function sharedBotFault(err: unknown): unknown {
  if (!isDeadChannel(err) || err.scope !== 'connection') return err;
  console.error('[telegram] the shared bot token was rejected:', err.message);
  return new Error('Telegram could not send this right now. This is on our side; try again shortly.');
}
