import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendAckReminders, type PendingAck } from '../services/ack-reminders.js';

const row = (over: Partial<PendingAck>): PendingAck =>
  ({ partnerName: 'Acme', ackToken: 't1', partnerMeta: { contactEmail: 'a@example.com' }, ...over }) as PendingAck;

afterEach(() => vi.unstubAllGlobals());

describe('sendAckReminders', () => {
  it('counts only the sends the mail service accepted', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new Error('network'));
    vi.stubGlobal('fetch', fetchMock);
    const rows = [row({}), row({ ackToken: 't2' }), row({ ackToken: 't3' })];
    expect(await sendAckReminders(rows, 'key')).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('skips partners with no confirmation link or no email on file', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const rows = [row({ ackToken: null }), row({ partnerMeta: {} }), row({ partnerMeta: null })];
    expect(await sendAckReminders(rows, 'key')).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the key and the confirmation link', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await sendAckReminders([row({})], 'secret');
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers['Authorization']).toBe('Bearer secret');
    expect(JSON.parse(init.body).text).toContain('/ack/t1');
  });
});
