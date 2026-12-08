import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { buttonAfterCorrection, editTargets, editTelegramParts, PartialEditError } from '../lib/telegram-edit.js';

const long = (parts: number) => Array.from({ length: parts }, (_, i) => String(i).repeat(3000)).join('\n\n');
const ok = { ok: true, json: async () => ({ ok: true, result: true }) };

beforeEach(() => {
  mockFetch.mockReset();
  mockFetch.mockResolvedValue(ok);
});

describe('editTargets', () => {
  it('uses the stored ids when there are as many as the corrected text has parts', () => {
    expect(editTargets(['1', '2', '3'], '1', 'old', long(3))).toEqual(['1', '2', '3']);
  });

  it('gives up (a new message is sent instead) when the counts differ', () => {
    expect(editTargets(['1', '2'], '1', 'old', long(3))).toBeNull();
    expect(editTargets(['1', '2', '3'], '1', 'old', 'short')).toBeNull();
  });

  it('for a delivery with no stored ids, edits the one message when both texts fit in one', () => {
    expect(editTargets(null, '9', 'old', 'new')).toEqual(['9']);
  });

  it('for a delivery with no stored ids, gives up when either text is long or there is no message id', () => {
    expect(editTargets(null, '9', long(3), 'new')).toBeNull();
    expect(editTargets(null, '9', 'old', long(3))).toBeNull();
    expect(editTargets(null, null, 'old', 'new')).toBeNull();
  });
});

describe('editTelegramParts', () => {
  const body = (call: number) => JSON.parse(String(mockFetch.mock.calls[call]![1].body)) as Record<string, unknown>;
  const markup = { inline_keyboard: [[{ text: 'Confirm', callback_data: 'ack:tok' }]] };

  it('edits each part in place, in order, with the Confirm button on the last part only', async () => {
    await editTelegramParts('TOK', '-100', ['1', '2', '3'], long(3), markup);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(body(0)['message_id']).toBe(1);
    expect(body(1)['message_id']).toBe(2);
    expect(body(2)['message_id']).toBe(3);
    expect(body(0)['reply_markup']).toBeUndefined();
    expect(body(1)['reply_markup']).toBeUndefined();
    expect(body(2)['reply_markup']).toEqual(markup);
    expect(String(mockFetch.mock.calls[0]![0])).toContain('/editMessageText');
  });

  it('makes the corrected text safe for Telegram before editing', async () => {
    await editTelegramParts('TOK', '-100', ['1'], 'a < b <div>x</div>');
    expect(String(body(0)['text'])).toBe('a &lt; b &lt;div&gt;x&lt;/div&gt;');
  });

  it('stops and says so when Telegram refuses an edit', async () => {
    mockFetch.mockResolvedValueOnce(ok).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, description: 'Bad Request: message to edit not found' }),
    });
    await expect(editTelegramParts('TOK', '-100', ['1', '2', '3'], long(3))).rejects.toThrow(
      'Telegram edit error: Bad Request: message to edit not found',
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('treats "message is not modified" on an unchanged part as done, not as a failure', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, description: 'Bad Request: message is not modified' }),
    });
    await expect(editTelegramParts('TOK', '-100', ['1'], 'same text')).resolves.toBeUndefined();
  });

  it('reports a half-edited message when a later part is refused, and a plain error when the first is', async () => {
    const refused = {
      ok: false,
      json: async () => ({ ok: false, description: 'Bad Request: message to edit not found' }),
    };
    mockFetch.mockResolvedValueOnce(ok).mockResolvedValueOnce(refused);
    await expect(editTelegramParts('TOK', '-100', ['1', '2'], long(2))).rejects.toBeInstanceOf(PartialEditError);
    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(refused);
    const err = await editTelegramParts('TOK', '-100', ['1', '2'], long(2)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PartialEditError);
  });

  it('waits out one short rate limit and retries the same part', async () => {
    vi.useFakeTimers();
    const limited = {
      ok: false,
      status: 429,
      json: async () => ({ ok: false, description: 'Too Many Requests', parameters: { retry_after: 2 } }),
    };
    mockFetch.mockResolvedValueOnce(limited).mockResolvedValueOnce(ok);
    const done = editTelegramParts('TOK', '-100', ['1'], 'text');
    await vi.advanceTimersByTimeAsync(2000);
    await expect(done).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('does not wait for a long rate limit', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ ok: false, description: 'Too Many Requests', parameters: { retry_after: 600 } }),
    });
    await expect(editTelegramParts('TOK', '-100', ['1'], 'text')).rejects.toThrow('Too Many Requests');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('buttonAfterCorrection', () => {
  it('keeps Confirm for a partner who has not confirmed', () => {
    expect(buttonAfterCorrection({ token: 'tok', acknowledged: false })).toEqual({
      inline_keyboard: [[{ text: 'Confirm', callback_data: 'ack:tok' }]],
    });
  });

  it('shows Confirmed for a partner who already confirmed', () => {
    expect(buttonAfterCorrection({ token: 'tok', acknowledged: true })?.inline_keyboard[0]![0]!.text).toBe(
      '✓ Confirmed',
    );
  });

  it('shows no button when confirmation was not asked for', () => {
    expect(buttonAfterCorrection(null)).toBeUndefined();
  });
});
